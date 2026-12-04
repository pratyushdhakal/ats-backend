// Safe production deploy for the Cloudflare Worker.
//
//   npm run deploy:live            # asks for confirmation
//   npm run deploy:live -- --yes  # non-interactive (CI)
//   npm run deploy:live -- --dry-run
//
// Why a script: the Worker has NO boot-time migration (src/worker.ts never
// calls runMigrations), so the live database must be migrated BEFORE the new
// code is deployed. Doing that by hand is the one step that is easy to forget,
// and forgetting it ships code that expects a schema the database does not
// have. The order here is deliberate and not configurable.
//
// The live connection string is a Worker secret and wrangler cannot read it
// back, so keep a copy in `.env.live` (gitignored):
//
//   LIVE_DATABASE_URL=postgresql://...
//
// A shell-provided LIVE_DATABASE_URL wins over the file.

import fs from "node:fs"
import { spawnSync } from "node:child_process"
import { createInterface } from "node:readline/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const args = new Set(process.argv.slice(2))
const dryRun = args.has("--dry-run")
const assumeYes = args.has("--yes") || args.has("-y")

function fail(message) {
  console.error(`\n✖ ${message}\n`)
  process.exit(1)
}

function readDatabaseUrl(file) {
  try {
    const text = fs.readFileSync(resolve(repoRoot, file), "utf8")
    const match = text.match(/^\s*(?:export\s+)?DATABASE_URL\s*=\s*([^\r\n]*)/m)
    return match ? match[1].trim().replace(/^["']|["']$/g, "") : null
  } catch {
    return null
  }
}

// ── where is live? ─────────────────────────────────────────────────────────
let liveUrl = process.env.LIVE_DATABASE_URL?.trim()
if (!liveUrl) {
  try {
    const text = fs.readFileSync(resolve(repoRoot, ".env.live"), "utf8")
    const match = text.match(
      /^\s*(?:export\s+)?LIVE_DATABASE_URL\s*=\s*([^\r\n]*)/m
    )
    liveUrl = match ? match[1].trim().replace(/^["']|["']$/g, "") : undefined
  } catch {
    // handled below
  }
}

if (!liveUrl) {
  fail(
    "LIVE_DATABASE_URL is not set.\n" +
      "  Create .env.live with:  LIVE_DATABASE_URL=postgresql://...\n" +
      "  (that is the same value as the Worker's DATABASE_URL secret —\n" +
      "   wrangler secrets are write-only, so keep a copy here)"
  )
}

let liveHost
try {
  liveHost = new URL(liveUrl).hostname
} catch {
  fail("LIVE_DATABASE_URL is not a valid postgres:// URL")
}

if (/^(localhost|127\.0\.0\.1)$/.test(liveHost)) {
  fail(`LIVE_DATABASE_URL points at ${liveHost} — that is not a live database`)
}

// Guard against the classic mistake: staging URL pasted into .env.live.
for (const file of [".env", ".dev.vars"]) {
  const other = readDatabaseUrl(file)
  if (!other) continue
  try {
    if (new URL(other).hostname === liveHost) {
      fail(
        `LIVE_DATABASE_URL is the same host as ${file} (${liveHost}).\n` +
          "  That is the staging/test database — refusing to treat it as live."
      )
    }
  } catch {
    // ignore unparseable local files
  }
}

// ── plan ───────────────────────────────────────────────────────────────────
console.log("\nLive deploy plan")
console.log(`  database : ${liveHost}`)
console.log("  1. tsc --noEmit              (fail before touching live)")
console.log("  2. wrangler deploy --dry-run (bundle check, no upload)")
console.log("  3. drizzle-kit migrate       (schema)")
console.log("  4. wrangler deploy           (code + wrangler.jsonc vars)")
console.log("  5. GET /health               (verify the Worker answers)\n")

if (dryRun) {
  console.log("--dry-run: nothing was executed.\n")
  process.exit(0)
}

if (!assumeYes) {
  if (!process.stdin.isTTY) {
    fail("Refusing to deploy non-interactively without --yes")
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(`Migrate ${liveHost} and deploy? [y/N] `)
  rl.close()
  if (!/^y(es)?$/i.test(answer.trim())) {
    console.log("aborted")
    process.exit(1)
  }
}

// ── steps ──────────────────────────────────────────────────────────────────
let migrated = false

function run(label, bin, binArgs, env = process.env) {
  console.log(`\n▶ ${label}`)
  const result = spawnSync(process.execPath, [resolve(repoRoot, bin), ...binArgs], {
    stdio: "inherit",
    env,
  })
  if (result.status !== 0) {
    fail(
      `${label} failed (exit ${result.status ?? "unknown"}).` +
        (migrated
          ? "\n  The live schema was already migrated; the previously deployed code is still running."
          : "\n  Nothing was migrated or deployed.")
    )
  }
}

// Typecheck and bundle BEFORE touching the live schema. A build failure after
// a migration would leave the live database ahead of the live code — harmless
// for additive changes, but destructive ones (e.g. 0018 drops a column the old
// code still reads) break production until the next successful deploy.
run("1/4 typecheck", "node_modules/typescript/bin/tsc", ["--noEmit"])

run("2/4 bundle check", "node_modules/wrangler/bin/wrangler.js", [
  "deploy",
  "--dry-run",
])

// dotenv in drizzle.config.ts never overrides an existing env var, so this
// wins over the staging DATABASE_URL in .env.
run("3/4 migrate live database", "node_modules/drizzle-kit/bin.cjs", ["migrate"], {
  ...process.env,
  DATABASE_URL: liveUrl,
})
migrated = true

// From here on the schema is new; if this fails, the old code is still live.
run("4/4 deploy Worker", "node_modules/wrangler/bin/wrangler.js", ["deploy"])

// ── health check ───────────────────────────────────────────────────────────
const wranglerConfig = fs.readFileSync(resolve(repoRoot, "wrangler.jsonc"), "utf8")
const workerOrigin = wranglerConfig.match(/"BETTER_AUTH_URL":\s*"([^"]+)"/)?.[1]

if (workerOrigin) {
  process.stdout.write(`\n▶ health ${workerOrigin}/health ... `)
  try {
    const res = await fetch(`${workerOrigin}/health`, {
      signal: AbortSignal.timeout(15_000),
    })
    const body = await res.text()
    console.log(`${res.status} ${body.slice(0, 80)}`)
    if (!res.ok) fail("the Worker is up but /health is not OK")
  } catch (err) {
    fail(`could not reach the Worker: ${err}`)
  }
}

console.log("\n✔ live deploy complete\n")
