import "dotenv/config"
import { serve } from "@hono/node-server"
import { app } from "./app.js"
import type { AppType } from "./app.js"

export { app }
export type { AppType }

serve(
  {
    fetch: app.fetch,
    port: 3000,
  },
  (info) => {
    console.log(`Server is running on http://localhost:${info.port}`)
  }
)
