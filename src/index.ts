import "dotenv/config"
import { serve } from "@hono/node-server"
import { app } from "./app.js"
import type { AppType } from "./app.js"

export { app }
export type { AppType }

const port = Number(process.env.PORT ?? 8000)

serve(
  {
    fetch: app.fetch,
    port,
  },
  (info) => {
    console.log(`Server is running on http://localhost:${info.port}`)
  }
)
