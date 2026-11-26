import { Hono } from "hono"
import { sValidator } from "@hono/standard-validator"
import { HTTPException } from "hono/http-exception"
import { requireAuth } from "../auth/session.middleware.js"
import { validationHook } from "../../lib/validation-error.js"
import {
  createOrganizationSchema,
  updateOrganizationSchema,
  deleteOrganizationSchema,
} from "./organization.schema.js"
import {
  createOrganization,
  getOrganizations,
  getOrgPermissions,
  updateOrganization,
  deleteOrganization,
} from "./organization.service.js"
import { orgOwner, orgUser, type OrgEnv } from "./organization.middleware.js"

// tRPC-free replacement for hireflow's
// organization.createOrganization (used by OrganizationOnboardingForm).
// POST /api/organizations { organizationName } -> 201 { id, name }
// Validation failures -> 400 { message, errors: { organizationName: { message, type } } }
// Unauthenticated -> 401 { message: "Unauthorized" }
//
// GET /api/organizations -> 200 [{ role, userId, createdAt, updatedAt, organization }]
// Mirrors hireflow's organization.getOrganizations (most-recent-first).
// Powers the org switcher + leave/delete flows that pick the next org.
// Unauthenticated -> 401.
//
// GET /api/organizations/:organizationId
// -> 200 { id, name, ownerId, role, permissions, createdAt, updatedAt }
// `permissions` mirrors hireflow's organization.getPermissions (derived from
// membership per request), embedded here so the frontend needs one round trip
// instead of separate getOrganization + getPermissions queries.
// Unauthenticated -> 401, invalid id -> 404, non-member -> 403.
export const organizationRoute = new Hono<OrgEnv>()
  .get("/", requireAuth, async (c) => {
    const user = c.get("user")!
    const orgs = await getOrganizations(user.id)
    return c.json(orgs, 200)
  })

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

  // PATCH /api/organizations/:organizationId  —  update the organization name
  // Mirrors hireflow's tRPC organization.updateOrganization (owner-only).
  // 200 { id, name }
  // Validation failures -> 400 { message, errors: { organizationName: { message, type } } }
  // Unauthenticated -> 401 { message: "Unauthorized" }
  // Non-owner / non-member -> 403
  .patch(
    "/:organizationId",
    ...orgOwner,
    sValidator("json", updateOrganizationSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { organizationName } = c.req.valid("json")
      const org = await updateOrganization(membership.organization.id, organizationName)
      return c.json(org, 200)
    })

  // DELETE /api/organizations/:organizationId  —  delete the organization (owner only)
  // Body: { confirm: "DELETE" } — missing or any other value -> 400, deletion rejected
  // 200 { id, name }
  // Unauthenticated -> 401, not a member -> 403, not the owner -> 403
  .delete(
    "/:organizationId",
    ...orgOwner,
    sValidator("json", deleteOrganizationSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { confirm } = c.req.valid("json")
      if (confirm !== "DELETE") {
        throw new HTTPException(400, {
          message: 'Type "DELETE" to confirm deletion.',
        })
      }
      const org = await deleteOrganization(membership.organization.id)
      return c.json(org, 200)
    })

