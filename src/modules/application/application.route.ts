import { Hono } from "hono"
import { sValidator } from "@hono/standard-validator"
import { HTTPException } from "hono/http-exception"
import { validationHook } from "../../lib/validation-error.js"
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from "../../lib/pg-error.js"
import {
  orgAdmin,
  type OrgEnv,
} from "../organization/organization.middleware.js"
import { createApplicationSchema } from "./application.schema.js"
import { createApplication } from "./application.service.js"
import { notifyCandidateApplicationCreated } from "./application.notify.js"

// POST /api/organizations/:organizationId/applications (orgAdmin).
// 201 -> application + job + candidate. 400 validation, 409 duplicate link,
// 404 unknown/cross-org job or candidate. 401/403 via orgAdmin.
const DUPLICATE_LINK_MESSAGE = "This candidate is already linked to this job"
const NOT_FOUND_MESSAGE = "Job or candidate not found"

export const applicationRoute = new Hono<OrgEnv>().post(
  "/",
  ...orgAdmin,
  sValidator("json", createApplicationSchema, validationHook),
  async (c) => {
    const membership = c.get("membership")!
    const input = c.req.valid("json")

    let application
    try {
      application = await createApplication(membership.organization.id, input)
    } catch (err) {
      if (err instanceof HTTPException) throw err
      if (isUniqueViolation(err)) {
        return c.json({ message: DUPLICATE_LINK_MESSAGE }, 409)
      }
      if (isForeignKeyViolation(err)) {
        throw new HTTPException(404, { message: NOT_FOUND_MESSAGE })
      }
      throw err
    }

    if (!application) {
      throw new HTTPException(404, { message: NOT_FOUND_MESSAGE })
    }

    await notifyCandidateApplicationCreated(
      application,
      membership.organization.name
    )
    return c.json(application, 201)
  }
)
