import { Hono } from "hono";
import { auth } from "../auth/auth.js";
import { getBootstrap } from "./user.service.js";
// Optional auth: returns user:null when unauthenticated so public pages
// (login/register) can call this single endpoint instead of
// session-then-bootstrap. Protected pages treat user:null as "go to /login".
export const userRoute = new Hono().get("/bootstrap", async (c) => {
    const session = await auth.api.getSession({
        headers: c.req.raw.headers,
    });
    if (!session?.user) {
        return c.json({ user: null, defaultOrganizationId: null, organizationCount: 0 }, 200);
    }
    const { defaultOrganizationId, organizationCount } = await getBootstrap(session.user.id);
    return c.json({
        user: {
            id: session.user.id,
            name: session.user.name,
            email: session.user.email,
            image: session.user.image ?? null,
        },
        defaultOrganizationId,
        organizationCount,
    }, 200);
});
