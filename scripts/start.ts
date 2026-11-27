// Start kontenera (obraz distroless, bez powłoki): migracje, pierwszy superadmin, serwer w tym samym procesie.
import { execFileSync } from "node:child_process"

const run = (...args: string[]) => execFileSync(process.execPath, args, { stdio: "inherit" })

// node_modules/.bin/prisma to skrypt powłoki, więc CLI wprost przez node.
run("node_modules/prisma/build/index.js", "migrate", "deploy")
run("scripts/seed-admin.ts")
await import(new URL("../.output/server/index.mjs", import.meta.url).href)
