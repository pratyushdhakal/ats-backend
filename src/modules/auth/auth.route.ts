import { Hono } from "hono"
import { auth } from "./auth.js"
import { sValidator } from "@hono/standard-validator"
import { loginSchema, registerSchema } from "./auth.schema.js"
import { validationHook } from "../../lib/validation-error.js"

// Where the browser lands after the magic link is verified.
// Must stay in sync with CORS_ORIGIN / better-auth trustedOrigins.
const frontendBase = (process.env.CORS_ORIGIN ?? "http://localhost:3000").replace(/\/+$/, "")
const callbackURL = `${frontendBase}/home`
const loginErrorCallbackURL = `${frontendBase}/login`
const registerErrorCallbackURL = `${frontendBase}/register`


export const authRoute = new Hono()
  .post("/login", sValidator("json", loginSchema, validationHook), async (c) => {
    const { email } = c.req.valid("json")
    const result = await auth.api.signInMagicLink({
      body: { email, callbackURL, errorCallbackURL: loginErrorCallbackURL, metadata: { intent: "login" } },
      headers: c.req.raw.headers,
    })
    return c.json(result)
  })
  .post("/register", sValidator("json", registerSchema, validationHook), async (c) => {
    const { email, name } = c.req.valid("json")
    const result = await auth.api.signInMagicLink({
      body: { email, name, callbackURL, errorCallbackURL: registerErrorCallbackURL, metadata: { intent: "signup" } },
      headers: c.req.raw.headers,
    })
    return c.json(result)
  })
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

