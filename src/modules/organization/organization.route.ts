import { Hono } from "hono"
import { sValidator } from "@hono/standard-validator"
import { requireAuth, type AuthEnv } from "../auth/session.middleware.js"
import { validationHook } from "../../lib/validation-error.js"
import { createOrganizationSchema } from "./organization.schema.js"
import { createOrganization } from "./organization.service.js"

// tRPC-free replacement for hireflow's
// organization.createOrganization (used by OrganizationOnboardingForm).
// POST /api/organizations { organizationName } -> 201 { id, name }
// Validation failures -> 400 { message, errors: { organizationName: { message, type } } }
// Unauthenticated -> 401 { message: "Unauthorized" }
export const organizationRoute = new Hono().post(
  "/",
  requireAuth,
  sValidator("json", createOrganizationSchema, validationHook),
  async (c) => {
    const user = c.get("user")!
    const { organizationName } = c.req.valid("json")
    const org = await createOrganization(user.id, organizationName)
    return c.json(org, 201)
  },
)
