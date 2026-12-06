import { getCookie, setCookie } from "hono/cookie"
import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { sValidator } from "@hono/standard-validator"
import { validationHook } from "../../lib/validation-error.js"
import { isUniqueViolation } from "../../lib/pg-error.js"
import { applicationIdRouteParamSchema } from "../application/application.schema.js"
import {
  publicApplySchema,
  publicApplyResendSchema,
  publicCandidateSessionSchema,
  publicConfirmSchema,
  publicDeclineSchema,
  publicSlugParamSchema,
  candidateApplicationUpdateSchema,
} from "./public.schema.js"
import {
  CANDIDATE_SESSION_TTL_SECONDS,
  applyToPublicJob,
  confirmApplication,
  confirmOwnApplication,
  createCandidateSession,
  declineApplication,
  declineOwnApplication,
  getOwnApplication,
  getOwnApplicationResumeContext,
  getPublicApplyOrganizationId,
  getPublicApplyStatus,
  getPublicJobBySlug,
  discardUnclaimedConfirmToken,
  resendConfirmApplication,
  updateOwnApplication,
} from "./public.service.js"
import type { PublicApplyResult } from "./public.service.js"
import { notifyPublicApplication, sendConfirmEmail } from "./public.notify.js"
import { createUploadSignature } from "../upload/cloudinary.js"
import {
  assertUploadContentType,
  assertUploadSize,
  resumeUploadSignatureSchema,
} from "../upload/upload.schema.js"
import { streamResume } from "../application/resume-response.js"

// Mounted at /api/public in app.ts (before the org routes, without any
// requireAuth). The only identity on these endpoints is the submitted
// email; cookie/token security lives in public.service.ts.
//
//   GET /jobs/:slug                    -> 200 preview | 404 unknown/closed
//   POST /jobs/:slug/apply             -> 201 created (pending|confirmed)
//                                        | 200 pending_refreshed / restarted
//                                          (a mint ships unless the rate
//                                          limit's floor/cap holds it back)
//                                        | 200 already_confirmed
//                                        | 409 declined (or first-apply race)
//                                        | 400 invalid resume reference
//                                        | 404 unknown/closed
//   POST /jobs/:slug/uploads/signature -> 201 signed resume upload params
//                                        (job-scoped: apply needs no login)
//                                        | 404 unknown/closed
//   POST /jobs/:slug/apply/resend      -> 200 resent | 200 cooldown (the
//                                          floor is running, retryAfterSeconds
//                                          attached)
//                                        | 200 limit_reached (today's cap
//                                          is spent, retryAfterSeconds
//                                          attached)
//                                        | 200 noop (neutral) | 200 already
//                                        | 200 email_failed (mint discarded,
//                                          the floor un-anchored — immediate
//                                          retry OK)
//                                        | 409 declined | 404 unknown/closed
//   POST /jobs/:slug/apply/status      -> 200 pending (emailSent +
//                                          resendCooldownSeconds |
//                                          resendLimitReached) | 200 already
//                                        | 200 declined | 200 noop (neutral)
//                                        | 404 unknown/closed — read-only,
//                                          backs the refresh-proof panel
//   POST /applications/confirm         -> 200 + Set-Cookie | 410 invalid
//   POST /applications/decline         -> 200 | 410 invalid/used/expired
//   POST /candidate-sessions           -> 201 + Set-Cookie | 410 invalid
//                                          (emailed view token -> session)
//   GET  /applications/:applicationId  -> 200 | 401 session | 404 scope
//   PATCH /applications/:applicationId -> 200 | 401 session | 404 scope
//                                        | 400 invalid resume reference
//   POST /applications/:applicationId/uploads/signature
//                                        -> 201 signed resume upload params
//                                        | 401 session | 404 scope
//   GET  /applications/:applicationId/resume
//                                        -> 200 PDF (inline or ?download=1)
//                                        | 401 session | 404 scope/no resume
//                                        | 409 declined | 410 expired
//   POST /applications/:applicationId/confirm
//                                        -> 200 | 401 session | 404 scope
//                                          | 409 declined | 410 expired
//   POST /applications/:applicationId/decline
//                                        -> 200 | 401 session | 404 scope
//                                          | 409 declined | 410 expired
//
// The emailed view token is a credential, so opening the link POSTs it to
// /candidate-sessions; the resulting httpOnly cookie authorizes the safe
// GET, the PATCH, the confirm and the cancel on the application
// resource. The session proves inbox access — the same level the emailed
// confirm token carries — so a candidate sitting on the review page can
// submit or cancel a still-pending application without going back to
// their email.
//
// The session cookie is the ONLY cross-request state: proven browsers hit
// the confirmed path on repeat applies (see public.service.ts trust model).
const NOT_FOUND_MESSAGE = "Job not found or no longer accepting applications"
const ALREADY_APPLIED_MESSAGE = "You have already applied for this job"
const DECLINED_APPLY_MESSAGE =
  "You previously cancelled your application for this job"
const INVALID_LINK_MESSAGE =
  "This link is invalid, expired, or has already been used"
// The VIEW exchange needs its own sentence: view tokens are REUSABLE
// within their TTL — "already been used" would accuse the candidate's
// own successful clicks, while the real killers are rotation (newer
// email), a decline claim, expiry, or never existing. View-link deaths
// still collapse into ONE line (no tell which flavor fired); the word
// "used" just doesn't belong to this door.
const VIEW_LINK_INVALID_MESSAGE = "This link is invalid or has expired"
const DECLINED_MESSAGE = "This application was cancelled"
// GET/PATCH on a declined application: the candidate cancelled it via
// their emailed decline link, so their leftover active session may no
// longer read or edit it. The dedicated 409 lets the UI render its
// "you've cancelled" panel instead of the dead-link one.
const APPLICATION_DECLINED_MESSAGE = "You've cancelled this application"
// Swept by the expiry job: the confirmation window lapsed before the
// candidate confirmed, so the application never entered the pipeline.
// Distinct from a dead link and from a cancellation — the link works, the
// application simply expired — so the body carries `outcome: "expired"`
// and the job it belonged to, letting the UI explain the situation and
// offer the way back (re-apply from the job page).
const APPLICATION_EXPIRED_MESSAGE =
  "This application expired before it was confirmed"
const SESSION_REQUIRED_MESSAGE =
  "Your session has expired. Open the review link from your email again."

const SESSION_COOKIE = "hf_candidate_session"

// Cloudflare Workers are always served over https, but process.env.NODE_ENV may
// not reflect that under wrangler dev, so fall back to the runtime check.
const isCloudflareWorkers =
  globalThis.navigator?.userAgent === "Cloudflare-Workers"
const secureCookies =
  process.env.NODE_ENV === "production" ||
  (isCloudflareWorkers &&
    !(process.env.BETTER_AUTH_URL ?? "").startsWith("http://"))

// The one error shape every "this application expired" answer uses.
// Returned directly (not thrown) because the global onError handler
// rebuilds HTTPException bodies as `{ message }` and would drop the
// `outcome` tag the client branches on — same convention as the
// `outcome: "declined"` 409 above.
function expiredApplicationBody(data: {
  jobPublicSlug?: string | null
  organizationName?: string | null
  jobTitle?: string | null
}) {
  return {
    outcome: "expired" as const,
    status: "expired" as const,
    message: APPLICATION_EXPIRED_MESSAGE,
    jobPublicSlug: data.jobPublicSlug ?? null,
    organizationName: data.organizationName ?? null,
    jobTitle: data.jobTitle ?? null,
  }
}

// One gate for both candidate resume endpoints: the session must be live
// and must own the application, and a cancelled/expired row stays frozen.
function throwOwnApplicationAssetError(
  state: "session_invalid" | "forbidden" | "declined" | "expired"
): never {
  if (state === "session_invalid") {
    throw new HTTPException(401, { message: SESSION_REQUIRED_MESSAGE })
  }
  if (state === "forbidden") {
    throw new HTTPException(404, { message: "Application not found" })
  }
  if (state === "declined") {
    throw new HTTPException(409, { message: APPLICATION_DECLINED_MESSAGE })
  }
  throw new HTTPException(410, { message: APPLICATION_EXPIRED_MESSAGE })
}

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
    "/jobs/:slug/uploads/signature",
    sValidator("param", publicSlugParamSchema, validationHook),
    sValidator("json", resumeUploadSignatureSchema, validationHook),
    async (c) => {
      const { slug } = c.req.valid("param")
      const input = c.req.valid("json")
      assertUploadSize(input.size)
      assertUploadContentType("resume", input.contentType)

      // Apply is open to anyone, so this signature is job-scoped (the
      // org folder is the boundary). The write path re-checks the key
      // against that folder.
      const organizationId = await getPublicApplyOrganizationId(slug)
      if (!organizationId) {
        throw new HTTPException(404, { message: NOT_FOUND_MESSAGE })
      }

      return c.json(
        await createUploadSignature(
          organizationId,
          "resume",
          input.contentType
        ),
        201
      )
    }
  )
  .post(
    "/jobs/:slug/apply",
    sValidator("param", publicSlugParamSchema, validationHook),
    sValidator("json", publicApplySchema, validationHook),
    async (c) => {
      const { slug } = c.req.valid("param")
      const input = c.req.valid("json")

      let result: PublicApplyResult | null
      try {
        result = await applyToPublicJob(
          slug,
          input,
          getCookie(c, SESSION_COOKIE)
        )
      } catch (err) {
        // One row per (job, candidate): the two-tab FIRST-apply race can
        // still slip past the pair pre-select and surface as 23505 -> 409.
        // Any other duplicate shape comes back as a typed outcome below.
        if (!isUniqueViolation(err)) throw err
        return c.json({ message: ALREADY_APPLIED_MESSAGE }, 409)
      }

      if (!result) {
        throw new HTTPException(404, { message: NOT_FOUND_MESSAGE })
      }
      if (result.outcome === "invalid_resume") {
        throw new HTTPException(400, { message: "Invalid resume reference" })
      }

      // After commit: best-effort email, never gates the response. The
      // notify layer decides per outcome which emails are legitimate
      // (minting is the email rule) so repeat submits cannot spam, and
      // reports whether a minted confirm email ACTUALLY delivered — that
      // distinction surfaces to the UI, never the applicationId.
      const notifyResult = await notifyPublicApplication(result, {
        name: input.name,
        email: input.email,
      })
      // Cooldown window as seen by the client: present after a mint
      // that DELIVERED (window restarts on delivery) and on silent
      // reuse (remaining); absent when a mint's delivery failed (the
      // discard un-anchored the ledger — retry is free right now).
      const resultConfirmCooldownSeconds =
        result.outcome === "pending_refreshed" || result.outcome === "restarted"
          ? result.confirmToken && !notifyResult.emailSent
            ? undefined
            : result.resendCooldownSeconds
          : undefined

      if (result.outcome === "declined") {
        return c.json(
          {
            outcome: result.outcome,
            status: result.status,
            jobTitle: result.jobTitle,
            organizationName: result.organizationName,
            message: DECLINED_APPLY_MESSAGE,
          },
          409
        )
      }
      if (result.outcome === "pending_refreshed" || result.outcome === "restarted") {
        return c.json(
          {
            outcome: result.outcome,
            status: result.status,
            jobTitle: result.jobTitle,
            organizationName: result.organizationName,
            snapshotChanged:
              result.outcome === "pending_refreshed"
                ? result.snapshotChanged
                : true,
            // Which application the pair points at + whether THIS browser
            // may manage it (it holds a session that owns it). The panel
            // offers view/edit/cancel only when canManage says yes.
            applicationId: result.applicationId,
            canManage: result.canManage,
            // Minted: the confirm email accompanied this submit and
            // emailSent reports actual delivery. In-window silent
            // reuse (no token): no email was in play, so emailSent is
            // omitted entirely — the panel falls back to the "your
            // earlier link still works" copy.
            ...(result.confirmToken
              ? { emailSent: notifyResult.emailSent }
              : {}),
            // The rolling-day cap is spent: no further link can be
            // emailed until a slot frees up. The panel says so (and
            // when) instead of showing a countdown that would never end.
            ...(result.outcome === "pending_refreshed" &&
            result.resendLimitReached
              ? {
                  resendLimitReached: true,
                  resendRetryAfterSeconds: result.resendRetryAfterSeconds,
                }
              : {}),
            // Server-truth resend window for the panel's button —
            // full after a mint, remaining on silent reuse — but
            // OMITTED when a mint's delivery FAILED: the discard
            // un-anchored the ledger, so the retry is free right now.
            ...(resultConfirmCooldownSeconds !== undefined
              ? { resendCooldownSeconds: resultConfirmCooldownSeconds }
              : {}),
          },
          200
        )
      }
      if (result.outcome === "created") {
        return c.json(
          {
            outcome: result.outcome,
            status: result.status,
            jobTitle: result.jobTitle,
            organizationName: result.organizationName,
            // Which application was created + whether THIS browser may
            // manage it. The trusted-browser path (created + confirmed)
            // holds a session, so the panel can link straight into the
            // review page; the pending path has no session yet, so it
            // must not offer those actions.
            applicationId: result.applicationId,
            canManage: result.canManage,
            // Pending creation: report actual delivery, not the mint — a
            // failed send must read as "no email yet" in the UI, and its
            // window is omitted for the same reason.
            ...(result.status === "pending"
              ? {
                  emailSent: notifyResult.emailSent,
                  ...(notifyResult.emailSent &&
                  result.resendCooldownSeconds !== undefined
                    ? {
                        resendCooldownSeconds:
                          result.resendCooldownSeconds,
                      }
                    : {}),
                }
              : {}),
          },
          201
        )
      }
      return c.json(
        {
          outcome: result.outcome,
          status: result.status,
          jobTitle: result.jobTitle,
          organizationName: result.organizationName,
          // The pair is already confirmed — the panel can link into the
          // review page when this browser holds a session for it.
          applicationId: result.applicationId,
          canManage: result.canManage,
        },
        200
      )
    }
  )
  .post(
    "/jobs/:slug/apply/resend",
    sValidator("param", publicSlugParamSchema, validationHook),
    sValidator("json", publicApplyResendSchema, validationHook),
    async (c) => {
      const { slug } = c.req.valid("param")
      const { email } = c.req.valid("json")

      let result
      try {
        result = await resendConfirmApplication(slug, email)
      } catch (err) {
        if (!isUniqueViolation(err)) throw err
        // Only the token-mint can violate a unique; the race winner
        // already emailed their fresh link. Lose quietly — the panel
        // context comes from the already-loaded job, not this body.
        return c.json(
          {
            outcome: "noop",
            status: "pending",
            jobTitle: "",
            organizationName: "",
          },
          200
        )
      }

      if (!result) {
        throw new HTTPException(404, { message: NOT_FOUND_MESSAGE })
      }

      if (result.outcome === "cooldown") {
        // Locked: the last delivered email went out less than a minute
        // ago. No mint, no email — just the server-truth remainder for
        // the button countdown. (Refresh-safe: a page reload hits this
        // again on the next click and re-syncs the clock.)
        return c.json(
          {
            outcome: result.outcome,
            status: result.status,
            jobTitle: result.jobTitle,
            organizationName: result.organizationName,
            retryAfterSeconds: result.retryAfterSeconds,
          },
          200
        )
      }

      if (result.outcome === "limit_reached") {
        // The rolling-day cap is spent for this application: no email can
        // go out until a slot frees up. Say so, with the server-truth
        // time — a dead button would read as a broken page.
        return c.json(
          {
            outcome: result.outcome,
            status: result.status,
            jobTitle: result.jobTitle,
            organizationName: result.organizationName,
            retryAfterSeconds: result.retryAfterSeconds,
          },
          200
        )
      }

      if (result.outcome === "resent" && result.confirmToken) {
        // A mint went out — email the fresh link with the response.
        const sent = await sendConfirmEmail(
          { name: result.applicantName, email },
          {
            jobTitle: result.jobTitle,
            organizationName: result.organizationName,
            rawToken: result.confirmToken,
            applicationId: result.applicationId,
          }
        )
        if (!sent) {
          // The raw link only ever existed inside the failed email, so
          // this mint is dead weight: discard it (while unclaimed) and
          // answer honestly instead of claiming success. Discarding
          // also un-anchors the cooldown ledger — the very next resend
          // is allowed, per "failed send = button stays clickable".
          await discardUnclaimedConfirmToken(
            result.applicationId,
            result.confirmToken
          )
          return c.json(
            {
              outcome: "email_failed",
              status: "pending",
              jobTitle: result.jobTitle,
              organizationName: result.organizationName,
            },
            200
          )
        }
        return c.json(
          {
            outcome: "resent",
            status: "pending",
            jobTitle: result.jobTitle,
            organizationName: result.organizationName,
            // The mint just (re)started the window — carry it so the
            // button locks from server truth, not a client constant.
            resendCooldownSeconds: result.resendCooldownSeconds,
          },
          200
        )
      }

      // Only declined / already_confirmed / noop reach here — explicit
      // fields, no spread: declined stays a 409 and applicant identity
      // never lands in these bodies (probe neutral).
      if (result.outcome === "declined") {
        return c.json(
          {
            outcome: result.outcome,
            status: result.status,
            jobTitle: result.jobTitle,
            organizationName: result.organizationName,
            message: DECLINED_APPLY_MESSAGE,
          },
          409
        )
      }
      return c.json(
        {
          outcome: result.outcome,
          status: result.status,
          jobTitle: result.jobTitle,
          organizationName: result.organizationName,
        },
        200
      )
    }
  )
  .post(
    "/jobs/:slug/apply/status",
    sValidator("param", publicSlugParamSchema, validationHook),
    sValidator("json", publicApplyResendSchema, validationHook),
    async (c) => {
      const { slug } = c.req.valid("param")
      const { email } = c.req.valid("json")

      const result = await getPublicApplyStatus(slug, email)
      if (!result) {
        throw new HTTPException(404, { message: NOT_FOUND_MESSAGE })
      }
      return c.json(result, 200)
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
        secure: secureCookies,
        path: "/",
        maxAge: CANDIDATE_SESSION_TTL_SECONDS,
      })

      return c.json(
        {
          jobTitle: result.jobTitle,
          organizationName: result.organizationName,
          applicantName: result.applicantName,
          // Lets the success screen offer "View or edit your application"
          // without another email: the session cookie set above already
          // authorizes the review page for this application.
          applicationId: result.applicationId,
        },
        200
      )
    }
  )
  .post(
    "/applications/:applicationId/confirm",
    sValidator("param", applicationIdRouteParamSchema, validationHook),
    async (c) => {
      const sessionCookie = getCookie(c, SESSION_COOKIE)
      if (!sessionCookie) {
        throw new HTTPException(401, { message: SESSION_REQUIRED_MESSAGE })
      }

      const { applicationId } = c.req.valid("param")
      const result = await confirmOwnApplication(sessionCookie, applicationId)

      if (result.state === "session_invalid") {
        throw new HTTPException(401, { message: SESSION_REQUIRED_MESSAGE })
      }
      // Scope check failed: 404, no cross-candidate existence leak.
      if (result.state === "forbidden") {
        throw new HTTPException(404, { message: "Application not found" })
      }
      // Cancelled via the emailed decline link: frozen, never confirmed.
      if (result.state === "declined") {
        throw new HTTPException(409, {
          message: APPLICATION_DECLINED_MESSAGE,
        })
      }
      // Swept by the expiry job — the candidate applies again instead.
      if (result.state === "expired") {
        return c.json(
          expiredApplicationBody({
            jobPublicSlug: result.jobPublicSlug,
            organizationName: result.organizationName,
            jobTitle: result.jobTitle,
          }),
          410
        )
      }

      return c.json({ application: result.application }, 200)
    }
  )
  .post(
    "/applications/:applicationId/decline",
    sValidator("param", applicationIdRouteParamSchema, validationHook),
    async (c) => {
      const sessionCookie = getCookie(c, SESSION_COOKIE)
      if (!sessionCookie) {
        throw new HTTPException(401, { message: SESSION_REQUIRED_MESSAGE })
      }

      const { applicationId } = c.req.valid("param")
      const result = await declineOwnApplication(sessionCookie, applicationId)

      if (result.state === "session_invalid") {
        throw new HTTPException(401, { message: SESSION_REQUIRED_MESSAGE })
      }
      // Scope check failed: 404, no cross-candidate existence leak.
      if (result.state === "forbidden") {
        throw new HTTPException(404, { message: "Application not found" })
      }
      // Already cancelled: the same settled outcome the GET/PATCH gate
      // answers with, so the client renders one cancelled panel.
      if (result.state === "declined") {
        throw new HTTPException(409, {
          message: APPLICATION_DECLINED_MESSAGE,
        })
      }
      // Swept by the expiry job — the row is not in the pipeline anyway.
      if (result.state === "expired") {
        return c.json(
          expiredApplicationBody({
            jobPublicSlug: result.jobPublicSlug,
            organizationName: result.organizationName,
            jobTitle: result.jobTitle,
          }),
          410
        )
      }

      return c.json({ cancelled: true }, 200)
    }
  )
  .post(
    "/applications/decline",
    sValidator("json", publicDeclineSchema, validationHook),
    async (c) => {
      const { token } = c.req.valid("json")
      const result = await declineApplication(token)

      // Single-use + expiry + purpose all collapse into one client
      // message; a used decline token means the request already went
      // through (or raced), so 410 is correct in every failure case.
      //
      // `application_expired` is the one case that is NOT a dead link:
      // the link worked, but the row was swept by the expiry job, so
      // there was nothing to cancel. Its own body, so the page can say
      // what actually happened instead of "your application was removed".
      if (result.state === "application_expired") {
        return c.json(
          expiredApplicationBody({
            jobPublicSlug: result.jobPublicSlug,
            organizationName: result.organizationName,
            jobTitle: result.jobTitle,
          }),
          410
        )
      }
      if (result.state !== "ok") {
        throw new HTTPException(410, { message: INVALID_LINK_MESSAGE })
      }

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
  .post(
    "/candidate-sessions",
    sValidator("json", publicCandidateSessionSchema, validationHook),
    async (c) => {
      const { token } = c.req.valid("json")
      // A still-valid hf_candidate_session from an earlier visit lets the
      // service slide that row in place (same cookie identity continues)
      // instead of re-signing anything.
      const result = await createCandidateSession(
        token,
        getCookie(c, SESSION_COOKIE)
      )

      // Reusable within its TTL: only not_found/expired reach the client.
      // There is no `used` state — every valid click re-logs the candidate,
      // so the message must never say "already been used".
      //
      // `application_expired` is the one exception: the LINK is alive, the
      // application it points at was swept by the expiry job. It gets its
      // own body so the client can say what actually happened and offer
      // the way back instead of blaming the link.
      if (result.state === "application_expired") {
        return c.json(
          expiredApplicationBody({
            jobPublicSlug: result.jobPublicSlug,
            organizationName: result.organizationName,
            jobTitle: result.jobTitle,
          }),
          410
        )
      }
      if (result.state !== "ok") {
        throw new HTTPException(410, { message: VIEW_LINK_INVALID_MESSAGE })
      }

      // Same cookie contract as confirm: raw token in the httpOnly cookie,
      // sha256 in candidate_session. 90 days, refreshed on every click.
      // The session is the created resource; the application itself is
      // read with a safe GET using this cookie.
      setCookie(c, SESSION_COOKIE, result.sessionToken, {
        httpOnly: true,
        sameSite: "Lax",
        secure: secureCookies,
        path: "/",
        maxAge: CANDIDATE_SESSION_TTL_SECONDS,
      })
      c.header("Cache-Control", "no-store")
      c.header("Location", `/api/public/applications/${result.applicationId}`)
      return c.json({ applicationId: result.applicationId }, 201)
    }
  )
  .get(
    "/applications/:applicationId",
    sValidator("param", applicationIdRouteParamSchema, validationHook),
    async (c) => {
      const sessionCookie = getCookie(c, SESSION_COOKIE)
      if (!sessionCookie) {
        throw new HTTPException(401, { message: SESSION_REQUIRED_MESSAGE })
      }

      const { applicationId } = c.req.valid("param")
      const result = await getOwnApplication(sessionCookie, applicationId)

      if (result.state === "session_invalid") {
        throw new HTTPException(401, { message: SESSION_REQUIRED_MESSAGE })
      }
      // Scope check failed: the application exists but belongs to another
      // candidate (or is gone). 404 — no cross-candidate existence leak.
      if (result.state === "forbidden") {
        throw new HTTPException(404, { message: "Application not found" })
      }
      // Cancelled via the emailed decline link: the leftover session can
      // still authenticate, but the application is frozen and hidden.
      if (result.state === "declined") {
        throw new HTTPException(409, {
          message: APPLICATION_DECLINED_MESSAGE,
        })
      }
      // Swept by the expiry job: the candidate never confirmed it, so it
      // never reached the org. The leftover session may not read it — and
      // the body carries the job, so the client can offer "apply again".
      if (result.state === "expired") {
        return c.json(
          expiredApplicationBody({
            jobPublicSlug: result.jobPublicSlug,
            organizationName: result.organizationName,
            jobTitle: result.jobTitle,
          }),
          410
        )
      }

      // Personalized + cookie-authenticated: never cache it.
      c.header("Cache-Control", "private, no-store")
      return c.json({ application: result.application }, 200)
    }
  )
  .patch(
    "/applications/:applicationId",
    sValidator("param", applicationIdRouteParamSchema, validationHook),
    sValidator("json", candidateApplicationUpdateSchema, validationHook),
    async (c) => {
      const sessionCookie = getCookie(c, SESSION_COOKIE)
      if (!sessionCookie) {
        throw new HTTPException(401, { message: SESSION_REQUIRED_MESSAGE })
      }

      const { applicationId } = c.req.valid("param")
      const input = c.req.valid("json")
      const result = await updateOwnApplication(
        sessionCookie,
        applicationId,
        input
      )

      if (result.state === "session_invalid") {
        throw new HTTPException(401, { message: SESSION_REQUIRED_MESSAGE })
      }
      // Scope check failed: the application exists but belongs to another
      // candidate (or is gone). 404 — no cross-candidate existence leak.
      if (result.state === "forbidden") {
        throw new HTTPException(404, { message: "Application not found" })
      }
      // The resume key points outside this application's org folder.
      if (result.state === "invalid_resume") {
        throw new HTTPException(400, { message: "Invalid resume reference" })
      }
      // Cancelled via the emailed decline link: frozen row — no edits
      // from the leftover session.
      if (result.state === "declined") {
        throw new HTTPException(409, {
          message: APPLICATION_DECLINED_MESSAGE,
        })
      }
      // Swept by the expiry job: frozen for the same reason. The PATCH
      // must not write to a row that never entered the pipeline — quiet
      // edits there would resurface the moment an admin re-linked the
      // candidate.
      if (result.state === "expired") {
        return c.json(
          expiredApplicationBody({
            jobPublicSlug: result.jobPublicSlug,
            organizationName: result.organizationName,
            jobTitle: result.jobTitle,
          }),
          410
        )
      }

      return c.json({ application: result.application }, 200)
    }
  )
  .post(
    "/applications/:applicationId/uploads/signature",
    sValidator("param", applicationIdRouteParamSchema, validationHook),
    sValidator("json", resumeUploadSignatureSchema, validationHook),
    async (c) => {
      const sessionCookie = getCookie(c, SESSION_COOKIE)
      if (!sessionCookie) {
        throw new HTTPException(401, { message: SESSION_REQUIRED_MESSAGE })
      }

      const input = c.req.valid("json")
      assertUploadSize(input.size)
      assertUploadContentType("resume", input.contentType)

      const { applicationId } = c.req.valid("param")
      const context = await getOwnApplicationResumeContext(
        sessionCookie,
        applicationId
      )
      if (context.state !== "ok") {
        throwOwnApplicationAssetError(context.state)
      }

      // Session-scoped replacement: the folder comes from the application's
      // own org, never from the client.
      return c.json(
        await createUploadSignature(
          context.organizationId,
          "resume",
          input.contentType
        ),
        201
      )
    }
  )
  .get(
    "/applications/:applicationId/resume",
    sValidator("param", applicationIdRouteParamSchema, validationHook),
    async (c) => {
      const sessionCookie = getCookie(c, SESSION_COOKIE)
      if (!sessionCookie) {
        throw new HTTPException(401, { message: SESSION_REQUIRED_MESSAGE })
      }

      const { applicationId } = c.req.valid("param")
      const context = await getOwnApplicationResumeContext(
        sessionCookie,
        applicationId
      )
      if (context.state !== "ok") {
        throwOwnApplicationAssetError(context.state)
      }
      if (!context.resumeKey) {
        throw new HTTPException(404, { message: "No resume on file" })
      }

      return streamResume({
        applicantName: context.applicantName,
        fileName: context.resumeFileName,
        resumeKey: context.resumeKey,
        download: c.req.query("download") === "1",
        ifNoneMatch: c.req.header("if-none-match") ?? null,
        assetBytes: context.assetBytes,
        resourceType: context.resourceType,
        deliveryType: context.deliveryType,
      })
    }
  )
