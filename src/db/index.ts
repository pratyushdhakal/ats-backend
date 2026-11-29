import ws from "ws"
import { neonConfig, Pool } from "@neondatabase/serverless"
import { drizzle } from "drizzle-orm/neon-serverless"
import * as schema from "./schema.js"

// No `import "dotenv/config"` here: this module is part of BOTH runtime
// graphs. The Node entry (src/index.ts) loads dotenv on line 1, before
// anything reaches this file, and Cloudflare Workers has no .env file to
// read (its vars/secrets arrive via process.env from wrangler instead).

// Node 22+ ships a native WebSocket, but Neon's Pool driver is battle-tested
// against the `ws` package. The native (undici) socket surfaces connection
// failures as a bare `ErrorEvent` with no message and ~10s timeouts — exactly
// the `DrizzleQueryError ... cause: ErrorEvent` seen on every query
// (get-session, POST /api/organizations, even /health `select 1`).
// Pin the driver to `ws` so failures become real Postgres/network errors.
//
// On Cloudflare Workers this pin must NOT be applied: `ws` speaks raw TCP
// (a Node-ism), while Workers already provides a proper WebSocket client and
// is where `ws` would be wrong. Workers identify themselves via the
// navigator.userAgent set by the runtime.
const isCloudflareWorkers =
  globalThis.navigator?.userAgent === "Cloudflare-Workers"

if (!isCloudflareWorkers) {
  neonConfig.webSocketConstructor = ws as unknown as typeof WebSocket
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL! })

// Neon surfaces idle-connection failures (server closing an idle WebSocket,
// network blip, process teardown) as a Pool "error" event. Without a listener,
// Node's EventEmitter throws "Unhandled error" and kills the process — even
// though no query failed. Swallow-and-log here; the pool drops that client.
pool.on("error", (err: Error) => {
  console.error("[db] idle pool client error", err)
})

export const db = drizzle(pool, { schema })
