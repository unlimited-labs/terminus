# syntax=docker/dockerfile:1
# check=error=true
# Obraz budowany w kontenerze Linuksa (moduły natywne muszą pasować do platformy docelowej).
# Pomiary i źródła: docs/research/dockerfile-optymalizacja.md.

FROM node:26-slim AS deps
# Node 26 nie ma corepacka. pnpm tylko w etapach budowania.
RUN --mount=type=cache,id=terminus-npm,target=/root/.npm npm install -g pnpm@12.8.1
ENV pnpm_config_store_dir=/pnpm/store
WORKDIR /app
# Zależą tylko od manifestów i schematu (postinstall `prisma generate`), nie od src/.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
# Drugi cache: metadane i wynik weryfikacji lockfile'a wobec polityk z pnpm-workspace.yaml (~17 s sieci).
RUN --mount=type=cache,id=terminus-pnpm,target=/pnpm/store --mount=type=cache,id=terminus-pnpm-meta,target=/root/.cache/pnpm pnpm install --frozen-lockfile

# Produkcyjne node_modules (CLI Prismy, biblioteki skryptów): ta sama warstwa, dopóki nie zmienią się manifesty ani schemat.
FROM deps AS prod-deps
RUN --mount=type=cache,id=terminus-pnpm,target=/pnpm/store --mount=type=cache,id=terminus-pnpm-meta,target=/root/.cache/pnpm pnpm prune --prod --ignore-scripts

FROM deps AS build
COPY . .
RUN pnpm build

# Bez powłoki i menedżera pakietów; glibc i libssl są w obrazie (silnik migracji Prismy: debian-openssl-3.0.x).
FROM gcr.io/distroless/nodejs26-debian13:nonroot
WORKDIR /app
# `docker compose exec app node scripts/reset-password.ts <email>`: node z PATH.
ENV PATH=/nodejs/bin:$PATH NODE_ENV=production HOST=0.0.0.0 PORT=3000 TZ=Europe/Warsaw
# Rzadko zmieniane warstwy najpierw.
COPY --link --from=prod-deps /app/node_modules ./node_modules
COPY --link package.json prisma.config.ts ./
COPY --link prisma ./prisma
COPY --link scripts ./scripts
# src z etapu build, bo zawiera src/generated (klient Prismy dla skryptów).
COPY --link --from=build /app/src ./src
COPY --link --from=build /app/.output ./.output
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/login`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["scripts/start.ts"]
