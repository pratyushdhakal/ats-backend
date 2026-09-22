import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { auth } from "./auth.js";
export const sessionMiddleware = createMiddleware(async (c, next) => {
    const session = await auth.api.getSession({
        headers: c.req.raw.headers,
    });
    c.set("session", session);
    c.set("user", session?.user ?? null);
    await next();
});
export const requireAuth = createMiddleware(async (c, next) => {
    const session = await auth.api.getSession({
        headers: c.req.raw.headers,
    });
    if (!session) {
        throw new HTTPException(401, { message: "Unauthorized" });
    }
    c.set("session", session);
    c.set("user", session.user);
    await next();
});
