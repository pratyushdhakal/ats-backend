import { createMiddleware } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import z from "zod"
import { requireAuth, type AuthEnv } from "../auth/session.middleware.js"
import { getMembership } from "./organization.service.js"

export type Membership = NonNullable<Awaited<ReturnType<typeof getMembership>>>

export type OrgEnv = AuthEnv & {
  Variables: {
    membership: Membership
  }
}

// Mirrors hireflow tRPC:
// orgUserProcedure -> FORBIDDEN when not a member
// orgAdminProcedure -> FORBIDDEN when role !== "admin"
// orgCreatorProcedure -> FORBIDDEN when userId !== organization.ownerId
//
// Chain: requireAuth -> requireMembership -> requireAdmin / requireOwner.
// requireAdmin / requireOwner reuse context, no extra DB hit.

function resolveOrgId(c: { req: { param: (k: string) => string | undefined; query: (k: string) => string | undefined } }): string | undefined {
  return (
    c.req.param("organizationId") ??
    undefined
  )
}

export const requireMembership = createMiddleware<OrgEnv>(async (c, next) => {
  const user = c.get("user")
  if (!user) {
    throw new HTTPException(401, { message: "Unauthorized" })
  }

  const orgId = resolveOrgId(c as never)

  if (!orgId) {
    throw new HTTPException(400, { message: "Organization id is required" })
  }

  if (!z.uuid().safeParse(orgId).success) {
    throw new HTTPException(404, { message: "Organization not found" })
  }

  const membership = await getMembership(user.id, orgId)

  if (!membership) {
    throw new HTTPException(403, {
      message: "You are not a member of this organization.",
    })
  }

  c.set("membership", membership)

  await next()
})

export const requireAdmin = createMiddleware<OrgEnv>(async (c, next) => {
  const membership = c.get("membership")
  if (!membership) {
    throw new HTTPException(403, {
      message: "You are not a member of this organization.",
    })
  }
  if (membership.role !== "admin") {
    throw new HTTPException(403, {
      message: "You are not an admin of this organization.",
    })
  }

  await next()
})

export const requireOwner = createMiddleware<OrgEnv>(async (c, next) => {
  const membership = c.get("membership")
  const user = c.get("user")

  if (!user) {
    throw new HTTPException(401, { message: "Unauthorized" })
  }

  if (!membership) {
    throw new HTTPException(403, {
      message: "You are not a member of this organization.",
    })
  }
  if (membership.organization.ownerId !== user.id) {
    throw new HTTPException(403, {
      message: "You are not the owner of this organization.",
    })
  }

  await next()
})


export const orgUser = [requireAuth, requireMembership] as const
export const orgAdmin = [requireAuth, requireMembership, requireAdmin] as const
export const orgOwner = [requireAuth, requireMembership, requireAdmin, requireOwner] as const