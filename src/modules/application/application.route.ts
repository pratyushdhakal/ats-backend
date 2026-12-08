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
  getApplicationResume,
  getApplications,
} from "./application.service.js"
import { notifyCandidateApplicationCreated } from "./application.notify.js"
import {
  destroyAsset,
  isResumeKeyForOrganization,
} from "../upload/cloudinary.js"
import { streamResume } from "./resume-response.js"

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

      // A resumeKey must point inside this org's own folder — otherwise an
      // admin could attach another org's asset by guessing a public_id.
      if (
        input.resumeKey &&
        !isResumeKeyForOrganization(input.resumeKey, membership.organization.id)
      ) {
        throw new HTTPException(400, { message: "Invalid resume reference" })
      }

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

      // Best-effort cleanup: the row is already gone, so a Cloudinary hiccup
      // must not turn a successful delete into a 500. Leftovers are still
      // purgeable from the Media Library.
      if (deleted.resumeKey) {
        await destroyAsset(deleted.resumeKey, "raw", "authenticated").catch(
          (err) => console.error("[resume] Cloudinary destroy failed", err)
        )
      }

      return c.json(deleted.application, 200)
    }
  )
  .get(
    "/:applicationId/resume",
    ...orgUser,
    sValidator("param", applicationIdRouteParamSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { applicationId } = c.req.valid("param")
      const application = await getApplicationResume(
        membership.organization.id,
        applicationId
      )
      if (!application) {
        throw new HTTPException(404, { message: "Application not found" })
      }

      if (!application.resumeKey) {
        throw new HTTPException(404, { message: "No resume on file" })
      }

      return streamResume({
        applicantName: application.applicantName,
        fileName: application.resumeFileName,
        resumeKey: application.resumeKey,
        download: c.req.query("download") === "1",
        ifNoneMatch: c.req.header("if-none-match") ?? null,
        assetBytes: application.assetBytes,
        resourceType: application.resourceType,
        deliveryType: application.deliveryType,
      })
    }
  )
