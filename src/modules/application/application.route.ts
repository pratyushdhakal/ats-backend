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
  orgUser,
  type OrgEnv,
} from "../organization/organization.middleware.js"
import {
  applicationIdRouteParamSchema,
  createApplicationSchema,
  getApplicationsQuerySchema,
} from "./application.schema.js"
import {
  createApplication,
  deleteApplication,
  getApplications,
} from "./application.service.js"
import { notifyCandidateApplicationCreated } from "./application.notify.js"

// Mounted at /api/organizations/:organizationId/applications in app.ts.
//   getApplications    (orgUser)  -> GET    /
//                                  (?status=, ?jobId=, ?candidateId=,
//                                   ?confirmation=confirmed|declined)
//   createApplication  (orgAdmin) -> POST   /
//   deleteApplication  (orgAdmin) -> DELETE /:applicationId
// POST: 201 -> application + job + candidate. 400 validation,
// 409 active application already exists for the pair, 404 unknown/cross-org
// job or candidate. 401/403 via orgAdmin. GET list: 200, 401/403 via orgUser.
// DELETE: 200 -> same summary shape as list/create (one ApplicationItem
// type on the frontend). 404 unknown or cross-org id (both delete 0 rows
// server-side, no cross-org existence leak). 401/403 via orgAdmin.
const DUPLICATE_LINK_MESSAGE =
  "This candidate already has an active application for this job."
const NOT_FOUND_MESSAGE = "Job or candidate not found."

export const applicationRoute = new Hono<OrgEnv>()
  .get(
    "/",
    ...orgUser,
    sValidator("query", getApplicationsQuerySchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const filter = c.req.valid("query")
      const applications = await getApplications(
        membership.organization.id,
        filter
      )
      return c.json(applications, 200)
    }
  )
  .post(
    "/",
    ...orgAdmin,
    sValidator("json", createApplicationSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const input = c.req.valid("json")

      try {
        const application = await createApplication(membership.organization.id, input)

        if (!application) {
          throw new HTTPException(404, { message: NOT_FOUND_MESSAGE })
        }

        // An already-confirmed (Active) pair is a conflict, not a promote.
        // The service returns both names so the toast can name them.
        if ("conflict" in application) {
          return c.json(
            {
              message: `This candidate already has an active application for ${application.jobTitle}.`,
              jobTitle: application.jobTitle,
              candidateName: application.candidateName,
            },
            409
          )
        }

        await notifyCandidateApplicationCreated(
          application,
          membership.organization.name
        )
        return c.json(application, 201)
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

    })
  .delete(
    "/:applicationId",
    ...orgAdmin,
    sValidator("param", applicationIdRouteParamSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { applicationId } = c.req.valid("param")
      const deleted = await deleteApplication(
        membership.organization.id,
        applicationId
      )
      if (!deleted) {
        throw new HTTPException(404, { message: "Application not found" })
      }
      return c.json(deleted, 200)
    }
  )
