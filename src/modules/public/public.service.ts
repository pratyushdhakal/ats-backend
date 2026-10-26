import { and, eq, gt, isNull, sql } from "drizzle-orm"
import { createHash, randomBytes } from "node:crypto"
import { db } from "../../db/index.js"
import {
  applicationTable,
  applicationTokenTable,
  candidateSessionTable,
  candidateTable,
  jobTable,
  organizationTable,
} from "../../db/schema.js"
import type { PublicApplyInput } from "./public.schema.js"

// ---------------------------------------------------------------
// Public apply flow — the no-login candidate journey.
//
// Trust model ("did the person behind this browser prove they own the
// email?"):
//   1. First submit from an unknown browser -> application stays
//      `pending` and one ApplicationToken is issued; the RAW token
//      exists only inside the emailed link, the DB stores sha256.
//   2. Clicking the link (24h, single use) -> the linked pending
//      application flips to `confirmed` and a CandidateSession row is
//      created; its RAW token is set as an httpOnly cookie.
//   3. The next submit from a browser holding a valid session cookie
//      skips the email step entirely (straight to `confirmed`) and
//      slides the session forward: expiry = now + 90d again.
//
// TTL contract (route sends them in seconds/cookies; sweep can rely on
// the expires_at indexes added in migration 0012):
const CONFIRM_TOKEN_TTL_MS = 24 * 60 * 60 * 1000
const CANDIDATE_SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000

export const CANDIDATE_SESSION_TTL_SECONDS = Math.floor(
  CANDIDATE_SESSION_TTL_MS / 1000
)

// Same hash recipe as auth.service.ts magic-link tokens: sha256 ->
// base64url. Raw tokens are never persisted, so a DB leak contains
// nothing replayable.
function hashToken(token: string) {
  return createHash("sha256").update(token).digest("base64url")
}

// 32 random bytes -> 43-char base64url. Also used for the session cookie.
function generateToken() {
  return randomBytes(32).toString("base64url")
}

// ---------------------------------------------------------------
// Job preview for the public form. Only `active` + `isPublic` jobs are
// reachable by slug — drafts and closed postings 404 here.
// `organizationId` rides along for the apply flow's candidate lookup and
// is stripped by the route before the preview reaches the client.
// ---------------------------------------------------------------
export type PublicJobPreview = {
  id: string
  title: string
  description: string | null
  location: string | null
  workType: string
  organizationName: string
}

const jobPreviewColumns = {
  id: jobTable.id,
  title: jobTable.title,
  description: jobTable.description,
  location: jobTable.location,
  workType: jobTable.workType,
  organizationName: organizationTable.name,
  organizationId: jobTable.organizationId,
}

const activePublicJobFilter = (slugColumn: string) =>
  and(
    eq(jobTable.publicSlug, slugColumn),
    eq(jobTable.status, "active"),
    eq(jobTable.isPublic, true)
  )

export type PublicJobRow = PublicJobPreview & { organizationId: string }

export async function getPublicJobBySlug(
  slug: string
): Promise<PublicJobRow | null> {
  const [job] = await db
    .select(jobPreviewColumns)
    .from(jobTable)
    .innerJoin(
      organizationTable,
      eq(jobTable.organizationId, organizationTable.id)
    )
    .where(activePublicJobFilter(slug))
    .limit(1)
  return job ?? null
}

// ---------------------------------------------------------------
// POST /jobs/:slug/apply — one row per (job, candidate), trusted
// browsers skip the email step.
// ---------------------------------------------------------------
export type PublicApplyResult = {
  status: "confirmed" | "pending"
  jobTitle: string
  organizationName: string
  // RAW token for the emailed link — present only when the application
  // stays `pending`. The route persists nothing clickable.
  confirmToken?: string
}

export async function applyToPublicJob(
  slug: string,
  input: PublicApplyInput,
  sessionCookieToken?: string
): Promise<PublicApplyResult | null> {
  return db.transaction(async (tx) => {
    const [job] = await tx
      .select(jobPreviewColumns)
      .from(jobTable)
      .innerJoin(
        organizationTable,
        eq(jobTable.organizationId, organizationTable.id)
      )
      .where(activePublicJobFilter(slug))
      .limit(1)
    if (!job) return null

    // Identity: one row per (org, email). The stored unique is on the raw
    // email (case-sensitive), so SQL matches case-insensitively and new
    // rows are lowercased up front. No FOR UPDATE lock: the plain INSERT
    // + the (job, candidate) unique + the 23505 -> 409 mapping handle the
    // double-submit race, mirroring createApplication.
    const [existing] = await tx
      .select()
      .from(candidateTable)
      .where(
        and(
          eq(candidateTable.organizationId, job.organizationId),
          sql`lower(${candidateTable.email}) = ${input.email}`
        )
      )
      .limit(1)

    let candidate = existing
    if (!candidate) {
      const [created] = await tx
        .insert(candidateTable)
        .values({
          organizationId: job.organizationId,
          name: input.name,
          email: input.email,
          // candidate.phone is NOT NULL — public applies without a phone
          // store "" (application keeps its own NULLable snapshot).
          phone: input.phone ?? "",
          source: "application",
        })
        .returning()
      candidate = created
    }

    // "This browser already proved it's this person": cookie token ->
    // sha256 -> an unexpired session row owned by THIS candidate.
    let trusted = false
    if (sessionCookieToken) {
      const [session] = await tx
        .select()
        .from(candidateSessionTable)
        .where(
          and(
            eq(candidateSessionTable.candidateId, candidate.id),
            eq(candidateSessionTable.tokenHash, hashToken(sessionCookieToken)),
            gt(candidateSessionTable.expiresAt, new Date().toISOString())
          )
        )
        .limit(1)
      if (session) {
        trusted = true
        // Sliding window: every use re-anchors expiry at now + 90d.
        await tx
          .update(candidateSessionTable)
          .set({
            lastUsedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + CANDIDATE_SESSION_TTL_MS).toISOString(),
          })
          .where(eq(candidateSessionTable.id, session.id))
      }
    }

    const [application] = await tx
      .insert(applicationTable)
      .values({
        jobId: job.id,
        candidateId: candidate.id,
        // Snapshot: what THIS submission said. Never auto-synced from
        // candidate, so an admin renaming the candidate won't rewrite it.
        applicantName: input.name,
        applicantEmail: candidate.email,
        applicantPhone: input.phone ?? null,
        resume: input.resume ?? null,
        notes: input.notes ?? null,
        status: "applied",
        source: "application",
        confirmationStatus: trusted ? "confirmed" : "pending",
        confirmedAt: trusted ? new Date().toISOString() : null,
      })
      .returning()

    const result: PublicApplyResult = {
      status: trusted ? "confirmed" : "pending",
      jobTitle: job.title,
      organizationName: job.organizationName,
    }

    if (!trusted) {
      const confirmToken = generateToken()
      await tx.insert(applicationTokenTable).values({
        applicationId: application.id,
        tokenHash: hashToken(confirmToken),
        purpose: "confirm",
        expiresAt: new Date(Date.now() + CONFIRM_TOKEN_TTL_MS).toISOString(),
      })
      result.confirmToken = confirmToken
    }

    return result
  })
}

// ---------------------------------------------------------------
// POST /applications/confirm — flip `pending` to `confirmed` and mint
// the browser session.
// ---------------------------------------------------------------
export type ConfirmApplicationResult =
  | {
      state: "ok"
      sessionToken: string
      jobTitle: string
      organizationName: string
      applicantName: string
    }
  | { state: "used" | "expired" | "not_found" | "declined" }

export async function confirmApplication(
  token: string
): Promise<ConfirmApplicationResult> {
  // Minted before the lookup so ok-result assembly stays trivial; if the
  // token turns out invalid, the value is simply dropped (never stored).
  const sessionToken = generateToken()

  return db.transaction(async (tx) => {
    const [linkRow] = await tx
      .select({
        token: {
          id: applicationTokenTable.id,
          expiresAt: applicationTokenTable.expiresAt,
          usedAt: applicationTokenTable.usedAt,
        },
        application: {
          id: applicationTable.id,
          confirmationStatus: applicationTable.confirmationStatus,
          applicantName: applicationTable.applicantName,
        },
        candidateId: candidateTable.id,
        jobTitle: jobTable.title,
        organizationName: organizationTable.name,
      })
      .from(applicationTokenTable)
      .innerJoin(
        applicationTable,
        eq(applicationTokenTable.applicationId, applicationTable.id)
      )
      .innerJoin(jobTable, eq(applicationTable.jobId, jobTable.id))
      .innerJoin(
        organizationTable,
        eq(jobTable.organizationId, organizationTable.id)
      )
      .innerJoin(
        candidateTable,
        eq(applicationTable.candidateId, candidateTable.id)
      )
      .where(eq(applicationTokenTable.tokenHash, hashToken(token)))
      .limit(1)

    if (!linkRow) return { state: "not_found" }
    if (new Date(linkRow.token.expiresAt).getTime() <= Date.now()) {
      return { state: "expired" }
    }

    // Atomic single-use claim: `UPDATE ... WHERE used_at IS NULL` returns
    // the row only to the FIRST concurrent caller; a double-click race
    // collapses into `used` for everyone else without any extra locks.
    const usedAt = new Date().toISOString()
    const [claimed] = await tx
      .update(applicationTokenTable)
      .set({ usedAt })
      .where(
        and(
          eq(applicationTokenTable.id, linkRow.token.id),
          isNull(applicationTokenTable.usedAt)
        )
      )
      .returning()
    if (!claimed) return { state: "used" }

    if (linkRow.application.confirmationStatus === "declined") {
      return { state: "declined" }
    }
    if (linkRow.application.confirmationStatus === "pending") {
      // Only ever moves pending -> confirmed: an already-confirmed (or a
      // future sweeping 'expired') application is left untouched.
      await tx
        .update(applicationTable)
        .set({ confirmationStatus: "confirmed", confirmedAt: usedAt })
        .where(eq(applicationTable.id, linkRow.application.id))
    }

    await tx.insert(candidateSessionTable).values({
      candidateId: linkRow.candidateId,
      tokenHash: hashToken(sessionToken),
      expiresAt: new Date(Date.now() + CANDIDATE_SESSION_TTL_MS).toISOString(),
    })

    return {
      state: "ok",
      sessionToken,
      jobTitle: linkRow.jobTitle,
      organizationName: linkRow.organizationName,
      applicantName: linkRow.application.applicantName,
    }
  })
}
