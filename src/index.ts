import "dotenv/config"
import { serve } from "@hono/node-server"
import { app } from "./app.js"
import type { AppType } from "./app.js"
import { pool } from "./db/index.js"

export { app }
export type { AppType }

const port = Number(process.env.PORT ?? 8000)

const server = serve(
  {
    fetch: app.fetch,
    port,
  },
  (info) => {
    console.log(`Server is running on http://localhost:${info.port}`)
  }
)

// Let in-flight requests finish, then drain the Neon pool so its WebSockets
// close cleanly instead of erroring during process teardown (esp. tsx watch).
let shuttingDown = false
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (shuttingDown) return
    shuttingDown = true
    server.close(() => {
      pool
        .end()
        .catch((err) => console.error("[db] error draining pool", err))
        .finally(() => process.exit(0))
    })
    setTimeout(() => process.exit(0), 10_000).unref()
  })
}
