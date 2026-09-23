import { Hono } from "hono"
import { sValidator } from "@hono/standard-validator"
import { requireAuth } from "../auth/session.middleware.js"
import { validationHook } from "../../lib/validation-error.js"
import { createOrganizationSchema } from "./organization.schema.js"
import { createOrganization, getOrgPermissions } from "./organization.service.js"
import { orgUser, type OrgEnv } from "./organization.middleware.js"

// tRPC-free replacement for hireflow's
// organization.createOrganization (used by OrganizationOnboardingForm).
// POST /api/organizations { organizationName } -> 201 { id, name }
// Validation failures -> 400 { message, errors: { organizationName: { message, type } } }
// Unauthenticated -> 401 { message: "Unauthorized" }
//
// GET /api/organizations/:organizationId
// -> 200 { id, name, ownerId, role, permissions, createdAt, updatedAt }
// `permissions` mirrors hireflow's organization.getPermissions (derived from
// membership per request), embedded here so the frontend needs one round trip
// instead of separate getOrganization + getPermissions queries.
// Unauthenticated -> 401, invalid id -> 404, non-member -> 403.
export const organizationRoute = new Hono<OrgEnv>()

  .post(
    "/",
    requireAuth,
    sValidator("json", createOrganizationSchema, validationHook),
    async (c) => {
      const user = c.get("user")!
      const { organizationName } = c.req.valid("json")
      const org = await createOrganization(user.id, organizationName)
      return c.json(org, 201)
    })

  .get("/:organizationId", ...orgUser, async (c) => {
    const membership = c.get("membership")!
    const org = membership.organization
    return c.json(
      {
        id: org.id,
        name: org.name,
        ownerId: org.ownerId,
        role: membership.role,
        permissions: getOrgPermissions(membership),
        createdAt: org.createdAt,
        updatedAt: org.updatedAt,
      },
      200
    )
  })

