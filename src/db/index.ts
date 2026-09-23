import "dotenv/config"
import ws from "ws"
import { neonConfig, Pool } from "@neondatabase/serverless"
import { drizzle } from "drizzle-orm/neon-serverless"
import * as schema from "./schema.js"

// Node 22+ ships a native WebSocket, but Neon's Pool driver is battle-tested
// against the `ws` package. The native (undici) socket surfaces connection
// failures as a bare `ErrorEvent` with no message and ~10s timeouts —
// exactly the `DrizzleQueryError ... cause: ErrorEvent` seen on every query
// (get-session, POST /api/organizations, even /health `select 1`).
// Pin the driver to `ws` so failures become real Postgres/network errors.
neonConfig.webSocketConstructor = ws as unknown as typeof WebSocket

export const pool = new Pool({ connectionString: process.env.DATABASE_URL! })

// Neon surfaces idle-connection failures (server closing an idle WebSocket,
// network blip, process teardown) as a Pool "error" event. Without a listener,
// Node's EventEmitter throws "Unhandled error" and kills the process — even
// though no query failed. Swallow-and-log here; the pool drops that client.
pool.on("error", (err: Error) => {
  console.error("[db] idle pool client error", err)
})

export const db = drizzle(pool, { schema })
