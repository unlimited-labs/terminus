# Dockerfile: rozmiar obrazu, szybkość i debugowanie budowy

Badanie z 2026-11-27. Dotyczy `Dockerfile` z commita `20f4a44`. Środowisko: Windows 11, Docker Desktop
(Engine 29.9.2, WSL2, magazyn obrazów containerd), buildx 0.38.1, builder `desktop-linux` (driver
`docker`, BuildKit 0.34.0), 48 rdzeni. Host ma architekturę **x86_64**, więc budowa `linux/amd64` idzie
natywnie, bez emulacji QEMU.

Oznaczenia: **[zmierzone]** to pomiar z tej sesji, **[docs]** to źródło pierwotne z linkiem,
**[wniosek]** to rozumowanie bez bezpośredniego źródła.

Jednostki. `docker image ls` pokazuje „DISK USAGE” (rozpakowane warstwy plus skompresowane bloby w
magazynie containerd) i „CONTENT SIZE”, czyli rozmiar skompresowany. Push do rejestru i pull na VPS
przesyłają rozmiar skompresowany, dlatego to on jest podstawową miarą w tym dokumencie. `du -sh` w
kontenerze podaje MiB.

## TL;DR: ranking dla tego Dockerfile

| # | Zmiana | Zysk | Wysiłek | Ryzyko |
|---|---|---|---|---|
| 1 | Osobny etap `prod-deps` zależny tylko od manifestów i schematu, `COPY --link` w etapie końcowym | Przy zmianie samego `src/` warstwa `node_modules` zachowuje digest: zamiast ok. 129 MB skompresowanych wysyłasz ok. 4,6 MB (`src` + `.output`). Ciepła budowa z `--load`: 43 s → 14 s **[zmierzone]** | mały | małe; działa, dopóki lokalny cache BuildKit przetrwa |
| 2 | Bez globalnego pnpm w runtime; zamiast `pnpm reset-password` używasz `node --run reset-password -- <email>` | −55,6 MB skompresowane, −103 MB rozpakowane **[zmierzone]** | mały, plus aktualizacja README, SPEC i modelu zagrożeń | małe (sprawdzone end-to-end) |
| 3 | Cache mount na store pnpm i na `~/.cache/pnpm` | `pnpm install` po zmianie manifestu lub schematu: 20–23 s → 3,6–5,1 s **[zmierzone]** | mały | koszty: ok. 1 GB dysku na laptopie, +5,7 MB skompresowanej warstwy `node_modules` (kopiowanie zamiast hardlinków) |
| 4 | Paczki używane tylko przez frontend przenieść do `devDependencies` (zmiana w `package.json`) | `node_modules` w obrazie: 131 → 100,5 MB po gzip, 577 → 400 MiB rozpakowane **[zmierzone, bez testu e2e]** | średni | średnie; trzeba przetestować build, skrypty i migracje |
| 5 | Baza `gcr.io/distroless/nodejs26-debian13:nonroot` | 221 → 195 MB skompresowane (−26 MB) **[zmierzone, e2e OK]** | średni | średnie: brak powłoki, więc nie działa `sh -c` ani `node --run`; CMD trzeba przepisać na JS, a debugowanie jest trudniejsze |
| 6 | Rozszerzyć `.dockerignore` (`docs`, `e2e`, `tests`, `.claude`, `.agents`, `.impeccable`, `.fallow`, `*.md`) | Edycja dokumentacji przestaje unieważniać `COPY . .` i `pnpm build`; `.claude/settings.local.json` przestaje trafiać do etapu build | trywialny | brak **[wniosek, niezmierzone]** |

Same zmiany 1–3 (proponowany Dockerfile niżej) dają obraz **270,8 → 220,8 MB** skompresowany
(−18%) i **957 → 893 MB** rozpakowany. Wydanie zmieniające tylko kod przesyła wtedy kilka MB zamiast
ok. 130 MB. Opcje 4 i 5 są niezależne i można je dołożyć.

Czego nie warto robić:
- **Zamiana `pnpm prune` na `pnpm deploy`**: wynik ma ten sam rozmiar (577 MiB), a do tego kopiuje cały
  projekt **[zmierzone]**.
- **Usunięcie `apt-get install openssl`**: zysk to 0,5 MB i ok. 4 s, a [przewodnik Prisma 7 dla
  Dockera](https://www.prisma.io/docs/guides/v7/deployment/docker) zaleca ten pakiet.
- **Zewnętrzny cache (`--cache-to`)**: przy budowie z jednego laptopa nie jest potrzebny, bo lokalny
  cache BuildKit już trwa między budowami.

## Pomiary stanu obecnego

### Rozmiar i warstwy **[zmierzone]**

`docker image ls`: DISK USAGE 1,23 GB, CONTENT SIZE (skompresowany) **271 MB**. Suma rozpakowanych warstw
z `docker history` to **957 MB**.

| Warstwa | Rozpakowana | Skompresowana |
|---|---:|---:|
| debian trixie (z `node:26-slim`) | 87,7 MB | 29,8 MB |
| Node 26.13.1 (z `node:26-slim`) | 179 MB | 55,9 MB |
| `apt-get install openssl` | 1,5 MB | 0,5 MB |
| `npm install -g pnpm@12.8.1` | **103 MB** | **55,6 MB** |
| `COPY node_modules` | **566 MB** | **124,2 MB** |
| `COPY .output` | 16,4 MB | 4,3 MB |
| `src`, `prisma`, `scripts`, manifesty | 3,3 MB | 0,4 MB |

W warstwie pnpm jest 63 MB samego pnpm (`dist` 5 MB, zależności 58 MB), a resztę zajmuje cache npm
w `/root/.npm`.

W `/app/node_modules` jest 343 paczek, 540 MiB. Największe:
- `@prisma/client`: 71 MiB. Środowisko uruchomieniowe ma silniki WASM dla 5 baz danych.
- `lucide-react`: 44 MiB.
- `@prisma/studio-core`: 43 MiB.
- `prisma`: 41 MiB.
- `effect`: 34 MiB.
- `@electric-sql/pglite`: 24 MiB. Ciągnie go `@prisma/dev`, zależność CLI.
- `@prisma/engines`: 23 MiB. Binarka `schema-engine-debian-openssl-3.0.x`.
- `date-fns`: 21 MiB.
- `@base-ui/react`: 20 MiB.
- `@rolldown/binding-linux-x64-gnu`: 19 MiB.

Paczki narzędziowe trafiają do zależności produkcyjnych przez łańcuch od `@tanstack/react-start`
(`pnpm why --prod`):
- rolldown, z `@tanstack/router-plugin`;
- lightningcss, z `@tanstack/start-plugin-core`;
- prettier, z `@tanstack/router-generator`.

Pozostałości budowania w obecnym `node_modules` obrazu: `.nitro` (2,8 MB), `.vite-temp`, `.cache`.

### Co naprawdę ładuje się w runtime **[zmierzone]**

Śledziłem to hookiem `module.registerHooks` (`load`), podanym przez `NODE_OPTIONS=--import`, w
działającym kontenerze z bazą Postgres:

- **Serwer** (`node .output/server/index.mjs`, żądanie `GET /login`): 97 plików, **wszystkie z `.output`**,
  zero z `/app/node_modules`. Nitro dołącza `@prisma/client` i `tslib` do `.output/server/node_modules`
  (4,8 MB, `package.json` o nazwie `traced-node-modules`).
- **`prisma migrate deploy`** ładuje 35 paczek, m.in. `prisma`, `@prisma/config`, `effect`,
  `@prisma/studio-core`, `@prisma/dev`, `jiti`, `c12`. Do tego uruchamia binarkę schema engine.
- **`seed-admin`, `reset-password`, `reset-2fa`** ładują po 66 paczek: rodzinę better-auth,
  `@prisma/client`, `@prisma/adapter-pg` z `pg`, `nodemailer`, `zod`, `date-fns`, `consola`,
  `@t3-oss/env-core`, `@simplewebauthn/server`, `@peculiar/*` i inne.
- Razem: 99 z 343 katalogów `.pnpm`, 299 MiB.

Ograniczenie: śledziłem ścieżki „brak oczekujących migracji” i „superadmin już istnieje”. Ścieżek
„zastosuj migracje” i „utwórz konto” nie śledziłem, choć obie działały w testach e2e.

### Czasy budowy (driver docker, `--load`) **[zmierzone, po jednym pomiarze]**

| Scenariusz | Obecny | Proponowany |
|---|---:|---:|
| Zimna (`--no-cache`, obraz bazowy lokalnie) | 79 s | 74 s (69 s przy drugim przebiegu) |
| Bez zmian | 2 s | – |
| Zmiana jednego pliku w `src/` | **43 s** | **14 s** |
| Zmiana `prisma/schema.prisma` | 66 s (install 22,9 s, „reused 0”) | **42 s** (install 3,6 s) |
| Zmiana `package.json` (bez zmiany lockfile), tylko store w cache | – | 59 s (install 20,2 s) |

Różnica 79 s / 74 s / 69 s mieści się w szumie (jeden pomiar, wolne pobieranie z rejestru npm).
Przy zimnej budowie nie deklaruję zysku.

Rozkład zimnej budowy obecnego pliku:
- `pnpm install`: 22,9 s, w tym ok. 17 s weryfikacji polityk supply-chain, opisanej niżej;
- `pnpm build`: 5,2 s;
- `pnpm prune`: 3,9 s;
- `COPY node_modules`: 7,9 s;
- eksport: 24,7 s, w tym 12,7 s eksportu warstw i 11,9 s rozpakowania do magazynu obrazów przy `--load`.

Przy `--push` zamiast rozpakowania jest wysyłka. Czasów pusha nie mierzyłem, bo zadanie zabraniało
pushowania.

**Najważniejsze odkrycie.** W obecnym pliku po zmianie jednego pliku w `src/` warstwa `COPY node_modules`
dostaje **nowy digest** (`806abebae4dc…` → `31947ba6a523…`). Dzieje się tak, bo `pnpm prune` biegnie po
`COPY . .`. W efekcie każde wydanie wysyła do rejestru i ściąga na VPS ok. 124 MB skompresowanej warstwy,
nawet gdy zależności się nie zmieniły **[zmierzone digesty; wielkość transferu to wniosek z rozmiaru
warstwy]**.

### `docker buildx build --check .` **[zmierzone]**

```
#1 [internal] load build definition from Dockerfile
#1 transferring dockerfile: 1.80kB done
#2 [internal] load metadata for docker.io/library/node:26-slim
#3 [internal] load .dockerignore
Check complete, no warnings found.
```

Proponowany Dockerfile (niżej) też przechodzi bez ostrzeżeń.

## 1. Rozmiar obrazu

### Czy da się nie kopiować całego `node_modules`?

- **Serwer nie potrzebuje `/app/node_modules`** **[zmierzone]**. Dokumentacja Nitro: „You can now deploy
  the fully standalone `.output` directory” ([nitro.build/deploy/runtimes/node](https://nitro.build/deploy/runtimes/node)).
  Tam też: „In a production build Nitro already bundles almost everything: only native or otherwise
  non-bundleable packages and the ones listed in `traceDeps` stay external”
  ([nitro.build/config/build](https://nitro.build/config/build)). Dokumentacja nie wymienia wprost
  katalogu `.output/server/node_modules`, ale obecność tego katalogu potwierdziłem pomiarem.
- `node_modules` jest potrzebne tylko do `prisma migrate deploy` i do skryptów `scripts/*.ts`, które
  importują `src/server/*`. Prisma 7 to potwierdza: do `migrate deploy` w produkcji trzeba mieć paczkę
  `prisma`, „This can be worked around by making the `prisma` a production dependency”
  ([prisma.io/docs/orm/v7/…/deploy-database-changes-with-prisma-migrate](https://www.prisma.io/docs/orm/v7/prisma-client/deployment/deploy-database-changes-with-prisma-migrate)).
- Dolne granice **[zmierzone, gzip -6 z `tar` katalogu `node_modules`]**:

  | Zestaw zależności prod | Rozpakowane | Po gzip |
  |---|---:|---:|
  | obecne `dependencies` (prune) | 577 MiB / 343 paczek | 131 MB |
  | tylko to, czego używają skrypty i migracje* | 400 MiB / 218 paczek | 100,5 MB |
  | sam `prisma` (CLI) | 263 MiB / 143 paczek | 67 MB |

  \* W `dependencies` zostają: `@better-auth/{cimd,mcp,oauth-provider,passkey,prisma-adapter}`,
  `@date-fns/tz`, `@prisma/adapter-pg`, `@prisma/client`, `@t3-oss/env-core`, `better-auth`, `consola`,
  `date-fns`, `nodemailer`, `prisma`, `zod`. Resztę przenosisz do `devDependencies`. Nitro i tak
  bundluje serwer niezależnie od tego podziału. **Wariantu nie uruchamiałem end-to-end**: zmierzyłem
  tylko rozmiar. Ryzyko: wymagane peer dependencies better-auth. Listę ustaliłem z faktycznie
  ładowanych paczek.
- Samo CLI Prismy waży 67 MB po gzip i nie da się go sensownie wydzielić bez hacków. Przyczyny:
  - pełna paczka `prisma` ciągnie `@prisma/studio-core`, `@prisma/dev` (z PGlite) i `effect`, a
    `migrate deploy` ładuje z nich część **[zmierzone]**;
  - schema engine to nadal natywna binarka **[zmierzone: `prisma -v` → `schema-engine-debian-openssl-3.0.x`]**.
    Dokumentacja mówi tylko, że „As of Prisma ORM v7, Prisma ORM runs without Rust engines by default”
    i że zmienne `PRISMA_QUERY_ENGINE_*` nie są już obsługiwane
    ([engines](https://www.prisma.io/docs/orm/v6/more/internals/engines)). Strony, która wprost mówi,
    że schema engine pozostał binarką, nie znalazłem.
- Dalsze zmniejszenie wymagałoby zbundlowania `scripts/*.ts` w czasie budowy, np. jako dodatkowych
  wejść Vite albo zadań Nitro. Wtedy runtime potrzebowałby tylko CLI Prismy. To zmiana kodu, której
  nie mierzyłem.

### `pnpm deploy --prod` vs `pnpm prune --prod` vs `pnpm fetch`

- `pnpm deploy` służy do „Deploy a package from a workspace”, a od wersji 12.2.0 nie wymaga
  `injectWorkspacePackages` ([pnpm.io/cli/deploy](https://pnpm.io/cli/deploy)). Dokumentacja nie mówi
  nic o projektach z jedną paczką. **[zmierzone]** `pnpm --filter=terminus deploy --prod /prod/app`
  działa, ale daje te same 577 MiB `node_modules` i kopiuje cały projekt (`docs`, `e2e`, `Dockerfile`…),
  bo `package.json` nie ma pola `files`. Nic nie zyskujesz.
- `pnpm prune` w wersji 12 nie ma już zastrzeżenia o workspace ([pnpm.io/cli/prune](https://pnpm.io/cli/prune)).
  W obecnym pliku daje „Packages: +12 -642” w 3,9 s.
- `pnpm fetch` czyta wyłącznie lockfile i konfigurację, a z `--prod` pomija devDependencies
  ([pnpm.io/cli/fetch](https://pnpm.io/cli/fetch)). Dokumentacja Dockera w pnpm stawia go jako
  alternatywę dla cache mountów ([pnpm.io/docker](https://pnpm.io/docker)). Tu `pnpm install` i tak
  potrzebuje schematu Prismy, bo postinstall woła `prisma generate`, więc `fetch` dałby głównie
  niezależność od `prisma/`. Wybrałem cache mount, który jest prostszy.

### Globalny pnpm w runtime

- Kosztuje 55,6 MB skompresowanych i 103 MB rozpakowanych **[zmierzone]**.
- `node --run` „prepends `./node_modules/.bin` … to the `PATH`”, a „Any argument after `--` will be
  appended to the script”. Ograniczenia: nie uruchamia skryptów `pre`/`post` i nie ustawia zmiennych
  specyficznych dla menedżera pakietów ([nodejs.org/api/cli.html#--run](https://nodejs.org/api/cli.html#--run)).
- **[zmierzone]** W obecnym obrazie i w proponowanym oba polecenia działają, łącznie z bazą:
  ```
  docker compose exec app node --run reset-password -- <email>
  docker compose exec app node --run reset-2fa -- <email>
  ```
  Komunikat „.env not found” pochodzi z `--env-file-if-exists` i nie przeszkadza, bo zmienne podaje
  compose. Działa też bezpośrednie `node scripts/reset-password.ts <email>`.
- Po zmianie trzeba poprawić instrukcje w: `README.md:84-85`, `SPEC.md:44`, `docs/threat-model/system.md:137`
  (i pliki threat-dragon), komunikaty użycia w `scripts/reset-*.ts` oraz komentarz w `Dockerfile:21`.
  Lokalnie `pnpm reset-password` działa dalej.
- Instalacja samodzielnej binarki pnpm bez npm istnieje ([pnpm.io/installation](https://pnpm.io/installation)),
  ale przy tym podejściu w runtime pnpm nie jest potrzebny w ogóle.

### Obraz bazowy

| Baza | Skompresowany | Uwagi |
|---|---:|---|
| `node:26-slim` (trixie) | 85,7 MB (29,8 + 55,9) | glibc; ma `libssl.so.3`, nie ma `openssl` CLI **[zmierzone]** |
| `node:26-alpine` | 63,3 MB | musl; buildy Node na musl dla amd64 są oznaczone „Experimental” ([docker-node README](https://github.com/nodejs/docker-node/blob/main/README.md)); Prisma wymaga wtedy binarki `linux-musl-openssl-3.0.x`, a całe `node_modules` musiałoby być budowane na alpine. **Niezmierzone end-to-end.** |
| `gcr.io/distroless/nodejs26-debian13:nonroot` | 60,3 MB | bez powłoki i menedżera pakietów; wariant `:debug` ma busybox ([distroless README](https://github.com/GoogleContainerTools/distroless/blob/main/README.md)); obraz `base` ma glibc i libssl ([base README](https://github.com/GoogleContainerTools/distroless/blob/main/base/README.md)) |
| Docker Hardened Images (`dhi.io/node`) | – | rdzeń darmowy (Apache 2.0, Community), wymaga logowania do `dhi.io`; warianty runtime bez powłoki, warianty `-dev` z powłoką ([docs.docker.com/dhi](https://docs.docker.com/dhi/), [how-to/use](https://docs.docker.com/dhi/how-to/use/)). **Niesprawdzone**: nie pobierałem obrazu ani katalogu tagów Node 26. |

Test distroless **[zmierzone]** (`Dockerfile.distroless`: etapy budowania jak w propozycji, inna baza
końcowa):
- obraz ma 195 MB skompresowany i 808 MB rozpakowany;
- `prisma migrate deploy` stosuje 11 migracji bez ostrzeżeń o OpenSSL; Prisma sama wybiera
  `debian-openssl-3.0.x` bez `openssl` CLI;
- seed, serwer i healthcheck (`/nodejs/bin/node -e fetch…`) działają;
- `node scripts/reset-password.ts` działa;
- **`node --run reset-2fa` nie działa** („no such file or directory”). Prawdopodobnie potrzebuje
  powłoki **[wniosek]**.

Koszty distroless:
- CMD trzeba napisać w JS, bo `sh -c` nie działa, a `node_modules/.bin/prisma` to skrypt powłoki pnpm:
  ```
  CMD ["--input-type=module", "-e", "import { execFileSync } from 'node:child_process'; const run = (...a) => execFileSync(process.execPath, a, { stdio: 'inherit' }); run('node_modules/prisma/build/index.js', 'migrate', 'deploy'); run('scripts/seed-admin.ts'); await import('/app/.output/server/index.mjs')"]
  ```
  Czytelniej byłoby przenieść to do `scripts/start.ts`.
- Polecenia serwisowe: `docker compose exec app /nodejs/bin/node scripts/reset-password.ts <email>`.
- `docker exec … sh` przestaje działać przy diagnozie.

**OpenSSL.** Na slim bez `openssl` CLI Prisma też wykrywa `openssl-3.0.x` **[zmierzone: `prisma -v` po
`rm /usr/bin/openssl`]**. Przewodnik Prisma 7 zaleca jednak instalację OpenSSL („some older versions of
this image may come without `libssl` installed”, [guides/v7/deployment/docker](https://www.prisma.io/docs/guides/v7/deployment/docker)),
a wymagania systemowe Prismy 7 wymieniają OpenSSL 1.0.x/1.1.x/3.x ([system-requirements](https://www.prisma.io/docs/orm/v7/reference/system-requirements)).
Krok `apt-get` kosztuje 0,5 MB i 4 s, więc zostawiam go.

Usuwanie npm z `node:26-slim` (19 MB) nic nie da: npm siedzi w warstwie bazowej, a usunięcie pliku w
późniejszej warstwie nie zmniejsza obrazu **[wniosek z modelu warstw]**.

## 2. Szybkość budowy

### Kolejność warstw i unieważnianie cache

- Obecnie `COPY prisma` stoi przed `pnpm install`, bo postinstall (`prisma generate`) potrzebuje schematu.
  Każda zmiana schematu oznacza więc pełny reinstall: 22,9 s, „reused 0, downloaded 811”, bo store
  pnpm siedzi w warstwie, która też się unieważnia **[zmierzone]**. Propozycja tego nie zmienia, ale
  dzięki cache mountom reinstall trwa 3,6 s. Wyciągnięcie `prisma generate` poza install wymagałoby
  `--ignore-scripts`, a to blokuje też postinstall `@prisma/engines`, który ściąga binarkę schema
  engine. Nie testowałem tej drogi.
- `COPY . .` obejmuje wszystko, czego nie ma w `.dockerignore`: `docs/` (8,8 MB), `e2e/`, `tests/`,
  `.claude/` (z `settings.local.json`), `.agents/`. Zmiana w dokumentacji unieważnia więc `pnpm build`
  **[wniosek z semantyki COPY]**.
- Kluczowy problem z warstwą `node_modules` opisałem w „Pomiarach”. W propozycji etap `prod-deps`
  wychodzi z `deps` (manifesty i schemat), a nie z `build`. Po zmianie w `src/` digest warstwy
  `node_modules` zostaje ten sam (`07e9441655a5…`). Zmieniają się tylko `src` i `.output` **[zmierzone]**.
  Zmiana schematu nadal tworzy nową warstwę `node_modules` (`07e94…` → `cc765…`), czyli ok. 130 MB do
  wysłania przy wydaniu z migracją **[zmierzone]**.
- `COPY --link`: „Use `--link` to reuse already built layers in subsequent builds with `--cache-from`
  even if the previous layers have changed”. Pozwala też na rebase przy aktualizacji obrazu bazowego
  ([Dockerfile reference](https://docs.docker.com/reference/dockerfile/)). Tu warstwa `node_modules`
  nie zależy dzięki temu od warstw bazy.

### Cache mounty

- Semantyka (`id`, domyślnie `sharing=shared`, `locked`) i wzorzec dla apt (usunięcie `docker-clean`,
  `sharing=locked`) są w [Dockerfile reference](https://docs.docker.com/reference/dockerfile/) i
  [build/cache/optimize](https://docs.docker.com/build/cache/optimize/). Dla apt nie warto: instalacja
  `openssl` trwa ok. 4 s, a warstwa jest i tak cache'owana.
- **Store pnpm na cache mount** **[zmierzone]**: „reused 832, downloaded 0”, ale install nadal trwa
  20,2 s. Mają na to wpływ dwie rzeczy:
  1. `minimumReleaseAge` i `trustPolicy` z `pnpm-workspace.yaml`: pnpm 12 weryfikuje lockfile wobec
     rejestru („Verifying lockfile against supply-chain policies (1007 entries)”), co zajmuje
     **16,1–16,9 s** sieci przy każdym zimnym `/root/.cache/pnpm`. Nazwy ustawień są w
     [pnpm.io/settings](https://pnpm.io/settings/dependency-resolution); samego mechanizmu weryfikacji
     w dokumentacji nie znalazłem.
  2. Store na cache mount to inny system plików. pnpm pisze wtedy „Packages are copied from the
     content-addressable store”, a obecny plik „…hard linked…”. Identyczne pliki przestają być
     hardlinkami: `node_modules` rośnie z 566 do 605 MB rozpakowanych i o 5,7 MB po kompresji
     **[zmierzone]**.
- **Cache mount na `/root/.cache/pnpm`** **[zmierzone]**: install spada z 20,0 s do **5,1 s**, a
  weryfikacja kończy się komunikatem „verified 52s ago”. Ten katalog zawiera `metadata-full` (456 MB),
  `metadata` (57 MB) i `lockfile-verified.jsonl` z hashem lockfile i polityką. Mount musi być też na
  `pnpm prune`, bo inaczej prune powtarza weryfikację. **Nie wiem, jak długo ważny jest wpis
  weryfikacji** (otwarte pytanie).
- **`--no-cache` czyści cache mounty**: przy `--no-cache` było „reused 0”. Zgadza się to z
  [moby/buildkit#1092](https://github.com/moby/buildkit/pull/1092): przy no-cache zwalniane są cache
  mounty o pasującym id. Podobnie `--no-cache-filter <etap>`: moje eksperymenty z tym flagą wyzerowały
  store. Jeden pomiar zmiany schematu (58 s) jest przez to zawyżony; ważny jest powtórzony (42 s).
  Opiekunowie BuildKit piszą, że zawartość cache mountu to tylko optymalizacja
  ([moby/buildkit#7088](https://github.com/moby/buildkit/issues/7088)).
- `--mount=type=bind` (domyślnie tylko do odczytu, zapisy z `rw` są odrzucane po `RUN`,
  [Dockerfile reference](https://docs.docker.com/reference/dockerfile/)) mógłby zastąpić `COPY`
  manifestów przed installem. Tu zysku nie ma, bo `prisma generate` i `prune` i tak potrzebują plików
  w warstwie.

### Cache zewnętrzny, driver, emulacja, frontend

- „The default `docker` driver supports the `inline`, `local`, `registry`, and `gha` cache backends, but
  only if you have enabled the containerd image store” ([build/cache/backends](https://docs.docker.com/build/cache/backends/)).
  Magazyn containerd jest tu włączony (`driver-type: io.containerd.snapshotter.v1`). **[zmierzone]**
  `--cache-to type=local,dest=…,mode=max` kończy się kodem 0 i zapisuje 493 MB. W logu pojawiają się
  ponawiane błędy `ref layer-sha256:… locked … unavailable`, które nie przerywają budowy.
  `--cache-from` nie testowałem.
- Przy budowie z jednego laptopa zewnętrzny cache nie jest potrzebny, bo lokalny cache BuildKit trwa
  między budowami. Przydaje się przy drugim komputerze, CI albo po `buildx prune`. Wtedy `mode=max`
  zapisuje też warstwy etapów pośrednich ([backends](https://docs.docker.com/build/cache/backends/)).
  Cache mountów nie da się wyeksportować.
- Driver `docker-container` nie jest potrzebny: docker z containerd obsługuje cache backends i
  multi-platform. Builderów `dazzling_ishizaka` i `stupefied_jepsen` (nieaktywnych) nie testowałem.
- Emulacja: host to x86_64 (`docker info`), cel to `linux/amd64`, więc QEMU nie jest używane. Strona
  [multi-platform](https://docs.docker.com/build/building/multi-platform/) mówi o emulacji tylko przy
  innej architekturze hosta. Wprost tego nie stwierdza, to wniosek.
- `# syntax=docker/dockerfile:1` pobiera najnowszy frontend 1.x ([buildkit/frontend](https://docs.docker.com/build/buildkit/frontend/)).
  `docker buildx history inspect` pokazał materiał `pkg:docker/docker/dockerfile@1` **[zmierzone]**.
  Bez tej linii BuildKit 0.34 używa wbudowanego frontendu. Przy `# check=error=true` dokumentacja
  zaleca przypięcie wersji, bo nowe sprawdzenia mogą zepsuć budowę ([build/checks](https://docs.docker.com/build/checks/)).

## 3. Debugowanie budowy

Wszystkie polecenia poniżej sprawdziłem lokalnie, jeśli nie zaznaczono inaczej.

- **`--progress=plain`**: pełny log ze znacznikami czasu na krok. Z niego pochodzą wszystkie czasy w tym
  dokumencie. `rawjson` daje JSON lines ([buildx build](https://docs.docker.com/reference/cli/docker/buildx/build/)).
- **`--no-cache` i `--no-cache-filter <etap>`**: pierwszy pomija cache wszystkich kroków, drugi tylko
  wskazanych etapów. Oba zerują też cache mounty kroków, których dotyczą (sekcja 2).
- **`--target <etap>`**: buduje do wybranego etapu, np. `--target prod-deps`, żeby obejrzeć `node_modules`.
  Tak mierzyłem warianty zależności.
- **`docker buildx build --check .`** (skrót od `--call=check`, od Dockerfile 1.8 i buildx 0.15) ma 21
  reguł, m.in. `JSONArgsRecommended`, `SecretsUsedInArgOrEnv`, `CopyIgnoredFile`, `UndefinedVar`.
  Dyrektywy `# check=error=true` i `# check=skip=…` opisują [build/checks](https://docs.docker.com/build/checks/)
  i [reference/build-checks](https://docs.docker.com/reference/build-checks/).
- **`docker buildx history`** (`ls`, `inspect`, `logs`, `open`, `trace`, `export`, `import`, `rm`;
  od buildx 0.20–0.23, [reference](https://docs.docker.com/reference/cli/docker/buildx/history/)).
  `history ls` pokazuje listę z czasami, a `history inspect` cel, procent kroków z cache (np.
  „17/17 (53% cached)”), digesty materiałów i rewizję VCS. `logs <ref>` odtwarza log bez ponownej
  budowy. `trace` i `open` (Docker Desktop) testowałem tylko z `--help`.
- **`docker buildx debug`** jest eksperymentalne i wymaga `BUILDX_EXPERIMENTAL=1`. Przykład:
  `docker buildx debug --invoke /bin/sh build .` otwiera powłokę w kontenerze kroku, a `--on error`
  robi to dopiero po błędzie ([buildx debug](https://docs.docker.com/reference/cli/docker/buildx/debug/),
  [docs/debugging.md](https://github.com/docker/buildx/blob/master/docs/debugging.md)).
  `debug --help` działa; sesji interaktywnej nie uruchamiałem.
- **`docker buildx du [--verbose] [--filter type=exec.cachemount]`**: zajętość cache. Z `--verbose`
  widać id i opis cache mountów, po tym rozpoznałem `/terminus-pnpm` itd.
  ([buildx du](https://docs.docker.com/reference/cli/docker/buildx/du/)).
- **`docker buildx prune`**: `--filter id=…|type=…|until=…`, `--max-used-space`, `--reserved-space`.
  `--keep-storage` zniknęło z aktualnej dokumentacji ([buildx prune](https://docs.docker.com/reference/cli/docker/buildx/prune/)).
  Do czyszczenia samych cache mountów tego projektu służy `--filter id=<id>`.
- **`--metadata-file meta.json`**: zapisuje digest obrazu i inne metadane budowy (sprawdzone).
- **Porównywanie digestów warstw**:
  `docker image inspect <obraz> --format '{{range .RootFS.Layers}}{{println .}}{{end}}'`.
  Rozmiary skompresowanych warstw policzyłem z eksportu `--output type=oci,dest=img.tar` (manifest i
  config w `blobs/`).
- **dive** (zewnętrzne, nie Docker) przegląda pliki w warstwach. Tu go nie używałem; to samo dało
  `docker run --rm --entrypoint sh <obraz> -c "du -sh …"`.

## Proponowany Dockerfile

Zbudowałem go jako `Dockerfile.proposed` w scratchpadzie z kontekstem repo. `--check` przechodzi bez
ostrzeżeń.

Test end-to-end z Postgres 18 **[zmierzone]**:
- obraz ma 220,8 MB skompresowany i 893 MB rozpakowany;
- 11 migracji zastosowanych, superadmin utworzony, serwer słucha, healthcheck `healthy`, `GET /login`
  zwraca 200;
- `node --run reset-password -- <email>` i `node --run reset-2fa -- <email>` działają;
- pnpm nie ma w obrazie.

```dockerfile
# syntax=docker/dockerfile:1
# check=error=true

FROM node:26-slim AS base
# Prisma: silnik migracji to binarka debian-openssl-3.0.x (libssl3 jest w obrazie, `openssl` CLI służy do wykrycia wersji).
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS pnpm
# Node 26 nie ma corepacka. pnpm tylko w etapach budowania.
RUN --mount=type=cache,id=terminus-npm,target=/root/.npm npm install -g pnpm@12.8.1
ENV pnpm_config_store_dir=/pnpm/store

# Zależności: zależą tylko od manifestów i schematu (postinstall `prisma generate`), nie od src/.
FROM pnpm AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
RUN --mount=type=cache,id=terminus-pnpm,target=/pnpm/store --mount=type=cache,id=terminus-pnpm-meta,target=/root/.cache/pnpm pnpm install --frozen-lockfile

# Produkcyjne node_modules liczone równolegle z buildem; warstwa nie zmienia się przy zmianach w src/.
FROM deps AS prod-deps
RUN --mount=type=cache,id=terminus-pnpm,target=/pnpm/store --mount=type=cache,id=terminus-pnpm-meta,target=/root/.cache/pnpm pnpm prune --prod --ignore-scripts

FROM deps AS build
COPY . .
RUN pnpm build

FROM base
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 TZ=Europe/Warsaw
# Rzadko zmieniane warstwy najpierw. Ręcznie: `docker exec terminus node --run reset-password -- <email>`.
COPY --link --from=prod-deps /app/node_modules ./node_modules
COPY --link package.json prisma.config.ts ./
COPY --link prisma ./prisma
COPY --link scripts ./scripts
COPY --link --from=build /app/src ./src
COPY --link --from=build /app/.output ./.output
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/login`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node scripts/seed-admin.ts && exec node .output/server/index.mjs"]
```

Różnice wobec obecnego pliku:
- w runtime nie ma pnpm, `pnpm-lock.yaml`, `pnpm-workspace.yaml` ani zmiennej
  `pnpm_config_verify_deps_before_run`;
- `prod-deps` liczy się równolegle z `build`;
- `node_modules` w obrazie nie zawiera już `.nitro` i `.vite-temp`;
- `src` pochodzi z etapu `build`, bo zawiera `src/generated`, wygenerowane przez postinstall w `deps`
  (`.dockerignore` wyklucza `src/generated` z kontekstu).

Ten sam plik ze zmianą z rekomendacji 6 (`.dockerignore`) i 4 (`devDependencies`) nie wymaga dalszych
zmian w Dockerfile.

## Otwarte pytania / czego nie sprawdzono

- **Czas i wolumen `--push`** oraz pull na VPS: nie mierzyłem, bo zadanie zabraniało pushowania. Zysk
  ok. 124–130 MB na wydanie wyliczyłem z rozmiaru warstwy i stabilności digestu.
- **Jak długo ważny jest wpis w `lockfile-verified.jsonl`** pnpm 12. Od tego zależy, czy install
  z cache metadanych trwa 4 s także po dniach. Źródła nie znalazłem.
- **Wariant „frontend w devDependencies”**: zmierzyłem tylko rozmiar. Trzeba uruchomić `pnpm check`,
  e2e i start kontenera.
- **Alpine, DHI, driver `docker-container`, import `--cache-from`**: niezmierzone.
- **Wymagania systemowe Prisma 7** ([system-requirements](https://www.prisma.io/docs/orm/v7/reference/system-requirements))
  wymieniają Node ^20.19 / ^22.12 / ^24.0, a nie 26. Projekt działa na 26 (start kontenera OK), ale
  formalnie jest poza listą. Nowszą stronę ze statusem wersji znam tylko z wyników wyszukiwania
  (niezweryfikowane).
- **Źródła z drugiej ręki** (z wyszukiwarki, nie otwierane): usunięcie corepacka z Node 25+,
  katalog tagów DHI dla Node 26.
- **Wersje**: dostępne są już buildx 0.39.1, BuildKit 0.35.0 i frontend Dockerfile 1.29.0. Na Docker
  Hub tag `1` wskazywał jeszcze 1.28.0. pnpm ma 12.23.0 (komunikat „Update available” w logu). Prisma 8
  jest w RC i domyślny przewodnik Docker Prismy dotyczy już v8. Dla v7 korzystaj z `/guides/v7/…`.
- **Pomiary czasu to pojedyncze przebiegi** na 48-rdzeniowej maszynie z szybkim dyskiem. Liczą się
  różnice rzędu dziesiątek sekund, a nie pojedyncze sekundy.
