import { Hono } from "hono"
import type { Context } from "hono"
import { auth } from "./auth.js"
import { sValidator } from "@hono/standard-validator"
import { loginSchema, registerSchema, isSafeRedirect } from "./auth.schema.js"
import { validationHook } from "../../lib/validation-error.js"
import { frontendOrigins, frontendUrl } from "../../lib/frontend.js"

// One API serves several frontends (the deployed app AND localhost against the
// deployed API). A magic link must return to the frontend that asked for it —
// a single FRONTEND_URL sends half the users to a domain that is not running
// for them. The browser sends Origin on the POST that requests the link, and
// we only trust it if it is on the allow-list, so this can never be an open
// redirect built from a spoofed header.
//
// Falls back to FRONTEND_URL for callers with no Origin (curl, server-side).
function frontendForRequest(c: Context): string {
  const origin = c.req.header("origin")
  if (origin && frontendOrigins.includes(origin)) return origin
  return frontendUrl
}

export const authRoute = new Hono()
  .post(
    "/login",
    sValidator("json", loginSchema, validationHook),
    async (c) => {
      const { email, callbackURL } = c.req.valid("json")
      const frontendBase = frontendForRequest(c)
      const safe =
        callbackURL && isSafeRedirect(callbackURL) ? callbackURL : "/home"
      const result = await auth.api.signInMagicLink({
        body: {
          email,
          callbackURL: `${frontendBase}${safe}`,
          errorCallbackURL: `${frontendBase}/login?error=expired&redirect=${encodeURIComponent(safe)}`,
          metadata: { intent: "login" },
        },
        headers: c.req.raw.headers,
      })
      return c.json(result)
    },
  )
  .post(
    "/register",
    sValidator("json", registerSchema, validationHook),
    async (c) => {
      const { email, name, callbackURL } = c.req.valid("json")
      const frontendBase = frontendForRequest(c)
      const safe =
        callbackURL && isSafeRedirect(callbackURL) ? callbackURL : "/home"
      const result = await auth.api.signInMagicLink({
        body: {
          email,
          name,
          callbackURL: `${frontendBase}${safe}`,
          errorCallbackURL: `${frontendBase}/register?error=expired&redirect=${encodeURIComponent(safe)}`,
          metadata: { intent: "signup" },
        },
        headers: c.req.raw.headers,
      })
      return c.json(result)
    },
  )
  .post("/sign-out", async (c) => {
    const result = await auth.api.signOut({
      headers: c.req.raw.headers,
    })
    return c.json(result)
  })
  .get("/session", async (c) => {
    const session = await auth.api.getSession({
      headers: c.req.raw.headers,
    })
    return c.json(session)
  })
  .on(["POST", "GET"], "/*", (c) => auth.handler(c.req.raw))
