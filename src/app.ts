import { Hono } from "hono"
import { db } from "./db/index.js"
import { cors } from "hono/cors"
import { authRoute } from "./modules/auth/auth.route.js"
import { userRoute } from "./modules/user/user.route.js"
import { organizationRoute } from "./modules/organization/organization.route.js"
import { jobRoute } from "./modules/job/job.route.js"
import { candidateRoute } from "./modules/candidate/candidate.route.js"
import { applicationRoute } from "./modules/application/application.route.js"
import { publicRoute } from "./modules/public/public.route.js"
import { requireAuth, type AuthEnv } from "./modules/auth/session.middleware.js"
import { HTTPException } from "hono/http-exception"
import { APIError } from "better-auth/api"
import { logger } from "hono/logger"

const corsOrigin = process.env.CORS_ORIGIN ?? "http://localhost:3000"

// Chain every route call so TypeScript accumulates the route schema.
// Detached `app.route(...)` / `app.get(...)` statements discard their
// return value, leaving `typeof app` with an empty schema — which makes
// `hc<AppType>` collapse to `unknown` on the frontend.
export const app = new Hono<AuthEnv>()
  .onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json({ message: err.message }, err.status)
    }
    if (err instanceof APIError) {
      const status = (err.statusCode ?? 400) as 400
      return c.json({ message: err.body?.message ?? err.message }, status)
    }
    console.error(err)
    return c.json({ message: "Internal server error" }, 500)
  })
  .use("*", logger())
  .use(
    "/*",
    cors({
      origin: corsOrigin,
      allowHeaders: ["Content-Type", "Authorization"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      credentials: true,
    })
  )
  // Public routes carry no auth; mount them first so the frontend's
  // `hc<AppType>` always exposes them regardless of auth middleware order.
  .route("/api/public", publicRoute)
  .route("/api/auth", authRoute)
  .route("/api/me", userRoute)
  .route("/api/organizations", organizationRoute)
  .route("/api/organizations/:organizationId/jobs", jobRoute)
  .route("/api/organizations/:organizationId/candidates", candidateRoute)
  .route("/api/organizations/:organizationId/applications", applicationRoute)
  .get("/health", async (c) => {
    try {
      await db.execute("select 1")
      return c.json({ status: "ok", db: "connected" })
    } catch (e) {
      return c.json({ status: "error", db: "disconnected", error: String(e) }, 500)
    }
  })

export type AppType = typeof app
