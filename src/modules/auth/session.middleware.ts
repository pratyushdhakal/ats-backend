import { createMiddleware } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { auth } from "./auth.js"

export type AuthEnv = {
  Variables: {
    session: typeof auth.$Infer.Session | null
    user: typeof auth.$Infer.Session["user"] | null
  }
}

export const sessionMiddleware = createMiddleware<AuthEnv>(async (c, next) => {
  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  })

  c.set("session", session)
  c.set("user", session?.user ?? null)

  await next()
})

export const requireAuth = createMiddleware<AuthEnv>(async (c, next) => {
  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  })

  if (!session) {
    throw new HTTPException(401, { message: "Unauthorized" })
  }

  c.set("session", session)
  c.set("user", session.user)

  await next()
})
