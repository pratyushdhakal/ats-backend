// tsc only emits JavaScript — the .sql migration files and their
// meta/_journal.json never reach dist/, so the boot-time migrator
// (src/db/migrate.ts, which resolves the folder next to itself) would
// find nothing in production. Copy them after the compile.
import { cpSync, existsSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const from = resolve(repoRoot, "src", "db", "migrations")
const to = resolve(repoRoot, "dist", "db", "migrations")

if (!existsSync(from)) {
  console.error(`[build] no migrations found at ${from}`)
  process.exit(1)
}

cpSync(from, to, { recursive: true })
console.log(`[build] copied migrations -> ${to}`)
