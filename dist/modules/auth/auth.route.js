import { Hono } from "hono";
import { auth } from "./auth.js";
import { sValidator } from "@hono/standard-validator";
import { loginSchema, registerSchema, isSafeRedirect } from "./auth.schema.js";
import { validationHook } from "../../lib/validation-error.js";
// Where the browser lands after the magic link is verified.
// Must stay in sync with CORS_ORIGIN / better-auth trustedOrigins.
const frontendBase = (process.env.CORS_ORIGIN ?? "http://localhost:3000").replace(/\/+$/, "");
export const authRoute = new Hono()
    .post("/login", sValidator("json", loginSchema, validationHook), async (c) => {
    const { email, callbackURL } = c.req.valid("json");
    const safe = callbackURL && isSafeRedirect(callbackURL) ? callbackURL : "/home";
    const result = await auth.api.signInMagicLink({
        body: {
            email,
            callbackURL: `${frontendBase}${safe}`,
            errorCallbackURL: `${frontendBase}/login?error=expired&redirect=${encodeURIComponent(safe)}`,
            metadata: { intent: "login" },
        },
        headers: c.req.raw.headers,
    });
    return c.json(result);
})
    .post("/register", sValidator("json", registerSchema, validationHook), async (c) => {
    const { email, name, callbackURL } = c.req.valid("json");
    const safe = callbackURL && isSafeRedirect(callbackURL) ? callbackURL : "/home";
    const result = await auth.api.signInMagicLink({
        body: {
            email,
            name,
            callbackURL: `${frontendBase}${safe}`,
            errorCallbackURL: `${frontendBase}/register?error=expired&redirect=${encodeURIComponent(safe)}`,
            metadata: { intent: "signup" },
        },
        headers: c.req.raw.headers,
    });
    return c.json(result);
})
    .post("/sign-out", async (c) => {
    const result = await auth.api.signOut({
        headers: c.req.raw.headers,
    });
    return c.json(result);
})
    .get("/session", async (c) => {
    const session = await auth.api.getSession({
        headers: c.req.raw.headers,
    });
    return c.json(session);
})
    .on(["POST", "GET"], "/*", (c) => auth.handler(c.req.raw));
