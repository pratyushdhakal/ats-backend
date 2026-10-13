import { Hono } from "hono"
import { sValidator } from "@hono/standard-validator"
import { HTTPException } from "hono/http-exception"
import { validationHook } from "../../lib/validation-error.js"
import { orgAdmin, orgUser, type OrgEnv } from "../organization/organization.middleware.js"
import {
  createJobSchema, getJobsQuerySchema, jobIdRouteParamSchema, updateJobSchema
} from "./job.schema.js"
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
//   getJobs    (orgUser)  -> GET    /  (?status=, ?workType=, ?q=, ?excludeCandidateId=)
//   createJob  (orgAdmin) -> POST   /
//   updateJob  (orgAdmin) -> PUT    /:jobId
//   deleteJob  (orgAdmin) -> DELETE /:jobId
//
// List filters (all optional, combinable):
//   ?status=<jobStatus> — exact match on job status.
//   ?workType=<workType> — exact match on work type (remote|onsite|hybrid).
//   ?q=<search> — case-insensitive partial match on title + location + id
//     (description excluded to keep list search predictable + fast;
//     id is uuid cast to text so short-id prefix / full uuid both match).
//     Trimmed by getJobsQuerySchema, empty -> no filter; LIKE wildcards
//     (% _ \) are escaped so input matches literally.
//   ?excludeCandidateId=<uuid> — only jobs NOT already linked to that
//     candidate (anti-join on application, mirrors candidates?excludeJobId=).
//     Used by the Link Job picker so already-linked jobs never reach the
//     client.
// Plus GET one job (orgUser) for edit/detail pages — hireflow only had the
// list query, the edit dialog was fed from the cached list row.
// Status codes: list/get 200, create 201, update/delete 200.
// Validation failures -> 400 { message, errors } (RHF-compatible).
// Unauthenticated -> 401, non-member / non-admin -> 403, unknown id -> 404.
export const jobRoute = new Hono<OrgEnv>()
  .get(
    "/",
    ...orgUser,
    sValidator("query", getJobsQuerySchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { status, workType, q, excludeCandidateId } = c.req.valid("query")
      const jobs = await getJobs(membership.organization.id, { status, workType, q, excludeCandidateId })
      return c.json(jobs, 200)
    }
  )

  .get(
    "/:jobId",
    ...orgUser,
    sValidator("param", jobIdRouteParamSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { jobId } = c.req.valid("param")
      const job = await getJobById(membership.organization.id, jobId)
      if (!job) {
        throw new HTTPException(404, { message: "Job not found" })
      }
      return c.json(job, 200)
    }
  )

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

  .put(
    "/:jobId",
    ...orgAdmin,
    sValidator("param", jobIdRouteParamSchema, validationHook),
    sValidator("json", updateJobSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const input = c.req.valid("json")
      const { jobId } = c.req.valid("param")
      const updated = await updateJob(
        membership.organization.id,
        jobId,
        input
      )
      if (!updated) {
        throw new HTTPException(404, { message: "Job not found" })
      }
      return c.json(updated, 200)
    }
  )

  .delete(
    "/:jobId",
    ...orgAdmin,
    sValidator("param", jobIdRouteParamSchema, validationHook),
    async (c) => {
      const membership = c.get("membership")!
      const { jobId } = c.req.valid("param")
      const deleted = await deleteJob(membership.organization.id, jobId)
      if (!deleted) {
        throw new HTTPException(404, { message: "Job not found" })
      }
      return c.json(deleted, 200)
    })
