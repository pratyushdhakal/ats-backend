import "dotenv/config"
import { Pool } from "@neondatabase/serverless"
import { drizzle } from "drizzle-orm/neon-serverless"
import * as schema from "./schema.js"

export const pool = new Pool({ connectionString: process.env.DATABASE_URL! })

// Neon surfaces idle-connection failures (server closing an idle WebSocket,
// network blip, process teardown) as a Pool "error" event. Without a listener,
// Node's EventEmitter throws "Unhandled error" and kills the process — even
// though no query failed. Swallow-and-log here; the pool drops that client.
pool.on("error", (err: Error) => {
  console.error("[db] idle pool client error", err)
})

export const db = drizzle(pool, { schema })
