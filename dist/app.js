import { Hono } from "hono";
import { db, requestDb } from "./db/index.js";
import { cors } from "hono/cors";
import { authRoute } from "./modules/auth/auth.route.js";
import { userRoute } from "./modules/user/user.route.js";
import { organizationRoute } from "./modules/organization/organization.route.js";
import { jobRoute } from "./modules/job/job.route.js";
import { candidateRoute } from "./modules/candidate/candidate.route.js";
import { applicationRoute } from "./modules/application/application.route.js";
import { uploadRoute } from "./modules/upload/upload.route.js";
import { publicRoute } from "./modules/public/public.route.js";
import { requireAuth } from "./modules/auth/session.middleware.js";
import { HTTPException } from "hono/http-exception";
import { APIError } from "better-auth/api";
import { logger } from "hono/logger";
import { frontendOrigins } from "./lib/frontend.js";
// An array, not the raw env string: Hono matches an origin exactly against a
// string, so "http://a,http://b" would never match either caller.
const corsOrigins = frontendOrigins;
// Chain every route call so TypeScript accumulates the route schema.
// Detached `app.route(...)` / `app.get(...)` statements discard their
// return value, leaving `typeof app` with an empty schema — which makes
// `hc<AppType>` collapse to `unknown` on the frontend.
export const app = new Hono()
    .onError((err, c) => {
    if (err instanceof HTTPException) {
        return c.json({ message: err.message }, err.status);
    }
    if (err instanceof APIError) {
        const status = (err.statusCode ?? 400);
        return c.json({ message: err.body?.message ?? err.message }, status);
    }
    console.error(err);
    return c.json({ message: "Internal server error" }, 500);
})
    // Workers: every request gets its own DB instance — Cloudflare rejects any
    // I/O (e.g. a Neon WebSocket) created in one request and reused by another,
    // which is what made ~25% of requests fail with a bare 500. Node skips this
    // and keeps the shared process-wide pool (see src/db/index.ts).
    .use("*", async (_c, next) => {
    if (!requestDb.enabled)
        return next();
    const instance = requestDb.create(process.env.DATABASE_URL);
    try {
        await requestDb.run(instance, () => next());
    }
    finally {
        await requestDb.close(instance);
    }
})
    .use("*", logger())
    .use("/*", cors({
    origin: corsOrigins,
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
}))
    // Public routes carry no auth; mount them first so the frontend's
    // `hc<AppType>` always exposes them regardless of auth middleware order.
    .route("/api/public", publicRoute)
    .route("/api/auth", authRoute)
    .route("/api/me", userRoute)
    .route("/api/organizations", organizationRoute)
    .route("/api/organizations/:organizationId/jobs", jobRoute)
    .route("/api/organizations/:organizationId/candidates", candidateRoute)
    .route("/api/organizations/:organizationId/applications", applicationRoute)
    .route("/api/organizations/:organizationId/uploads", uploadRoute)
    .get("/health", async (c) => {
    try {
        await db.execute("select 1");
        return c.json({ status: "ok", db: "connected" });
    }
    catch (e) {
        return c.json({ status: "error", db: "disconnected", error: String(e) }, 500);
    }
});
