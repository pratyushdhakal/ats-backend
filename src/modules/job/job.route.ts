import { Hono } from "hono"
import { sValidator } from "@hono/standard-validator"
import { HTTPException } from "hono/http-exception"
import { validationHook } from "../../lib/validation-error.js"
import { orgAdmin, orgUser, type OrgEnv } from "../organization/organization.middleware.js"
import { createJobSchema, updateJobSchema } from "./job.schema.js"
import {
  createJob,
  deleteJob,
  getJobById,
  getJobs,
  updateJob,
} from "./job.service.js"

// REST replacement for hireflow's tRPC `jobsRouter`.
// Mounted at /api/organizations/:organizationId/jobs in app.ts, so the
// org id lives in the mount path — handlers only declare "/" / "/:jobId".
//   getJobs    (orgUser)  -> GET    /
//   createJob  (orgAdmin) -> POST   /
//   updateJob  (orgAdmin) -> PATCH  /:jobId
//   deleteJob  (orgAdmin) -> DELETE /:jobId
//
// Plus GET one job (orgUser) for edit/detail pages — hireflow only had the
// list query, the edit dialog was fed from the cached list row.
// Status codes: list/get 200, create 201, update/delete 200.
// Validation failures -> 400 { message, errors } (RHF-compatible).
// Unauthenticated -> 401, non-member / non-admin -> 403, unknown id -> 404.
export const jobRoute = new Hono<OrgEnv>()
  .get("/", ...orgUser, async (c) => {
    const membership = c.get("membership")!
    const jobs = await getJobs(membership.organization.id)
    return c.json(jobs, 200)
  })

  .get("/:jobId", ...orgUser, async (c) => {
    const membership = c.get("membership")!
    const job = await getJobById(
      membership.organization.id,
      c.req.param("jobId")!
    )
    if (!job) {
      throw new HTTPException(404, { message: "Job not found" })
    }
    return c.json(job, 200)
  })

  .post(
    "/",
    ...orgAdmin,
    sValidator("json", createJobSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const input = c.req.valid("json")
      const job = await createJob(membership.organization.id, input)
      return c.json(job, 201)
    }
  )

  .patch(
    "/:jobId",
    ...orgAdmin,
    sValidator("json", updateJobSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const input = c.req.valid("json")
      const updated = await updateJob(
        membership.organization.id,
        c.req.param("jobId")!,
        input
      )
      if (!updated) {
        throw new HTTPException(404, { message: "Job not found" })
      }
      return c.json(updated, 200)
    }
  )

  .delete("/:jobId", ...orgAdmin, async (c) => {
    const membership = c.get("membership")!
    const deleted = await deleteJob(
      membership.organization.id,
      c.req.param("jobId")!
    )
    if (!deleted) {
      throw new HTTPException(404, { message: "Job not found" })
    }
    return c.json(deleted, 200)
  })
