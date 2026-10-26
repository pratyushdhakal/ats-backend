import { getCookie, setCookie } from "hono/cookie"
import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { sValidator } from "@hono/standard-validator"
import { validationHook } from "../../lib/validation-error.js"
import { isUniqueViolation } from "../../lib/pg-error.js"
import {
  publicApplySchema,
  publicConfirmSchema,
  publicSlugParamSchema,
} from "./public.schema.js"
import {
  CANDIDATE_SESSION_TTL_SECONDS,
  applyToPublicJob,
  confirmApplication,
  getPublicJobBySlug,
} from "./public.service.js"
import { notifyPublicApplication } from "./public.notify.js"

// Mounted at /api/public in app.ts (before the org routes, without any
// requireAuth). The only identity on these endpoints is the submitted
// email; cookie/token security lives in public.service.ts.
//
//   GET /jobs/:slug                    -> 200 preview | 404 unknown/closed
//   POST /jobs/:slug/apply             -> 201 {status} | 409 duplicate
//                                        | 404 unknown/closed
//   POST /applications/confirm         -> 200 + Set-Cookie | 410 invalid
//
// The session cookie is the ONLY cross-request state: proven browsers hit
// the confirmed path on repeat applies (see public.service.ts trust model).
const NOT_FOUND_MESSAGE = "Job not found or no longer accepting applications"
const ALREADY_APPLIED_MESSAGE = "You have already applied for this job"
const INVALID_LINK_MESSAGE =
  "This link is invalid, expired, or has already been used"
const DECLINED_MESSAGE = "This application was declined"

const SESSION_COOKIE = "hf_candidate_session"

export const publicRoute = new Hono()
  .get(
    "/jobs/:slug",
    sValidator("param", publicSlugParamSchema, validationHook),
    async (c) => {
      const { slug } = c.req.valid("param")
      const job = await getPublicJobBySlug(slug)
      if (!job) {
        throw new HTTPException(404, { message: NOT_FOUND_MESSAGE })
      }
      // Strip the internal organizationId — the preview is world-visible.
      const { organizationId: _orgId, ...preview } = job
      return c.json(preview, 200)
    }
  )
  .post(
    "/jobs/:slug/apply",
    sValidator("param", publicSlugParamSchema, validationHook),
    sValidator("json", publicApplySchema, validationHook),
    async (c) => {
      const { slug } = c.req.valid("param")
      const input = c.req.valid("json")
      const sessionCookie = getCookie(c, SESSION_COOKIE) || undefined

      let result
      try {
        result = await applyToPublicJob(slug, input, sessionCookie)
      } catch (err) {
        // One row per (job, candidate) — covers the untrusted-identity
        // duplicate insert AND the equal-or-lowercase candidate email race
        // (two tabs first-apply): either 23505 collapses to this 409.
        if (isUniqueViolation(err)) {
          return c.json({ message: ALREADY_APPLIED_MESSAGE }, 409)
        }
        throw err
      }
      if (!result) {
        throw new HTTPException(404, { message: NOT_FOUND_MESSAGE })
      }

      // After commit (201 below is already guaranteed): email is
      // best-effort and must never gate the response.
      await notifyPublicApplication(result, {
        name: input.name,
        email: input.email,
      })
      return c.json(
        {
          status: result.status,
          jobTitle: result.jobTitle,
          organizationName: result.organizationName,
        },
        201
      )
    }
  )
  .post(
    "/applications/confirm",
    sValidator("json", publicConfirmSchema, validationHook),
    async (c) => {
      const { token } = c.req.valid("json")
      const result = await confirmApplication(token)

      if (result.state !== "ok") {
        if (result.state === "declined") {
          throw new HTTPException(410, { message: DECLINED_MESSAGE })
        }
        throw new HTTPException(410, { message: INVALID_LINK_MESSAGE })
      }

      // The raw session token lives ONLY here (cookie) — the DB keeps the
      // sha256. 90d lifetime mirrors candidate_session rows; `secure` keeps
      // localhost dev workable while production always gets https.
      setCookie(c, SESSION_COOKIE, result.sessionToken, {
        httpOnly: true,
        sameSite: "Lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: CANDIDATE_SESSION_TTL_SECONDS,
      })
      return c.json(
        {
          jobTitle: result.jobTitle,
          organizationName: result.organizationName,
          applicantName: result.applicantName,
        },
        200
      )
    }
  )
