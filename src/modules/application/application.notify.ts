import { sql } from "drizzle-orm"
import { resend } from "../../lib/email.js"
import {
  getApplicantAddedEmailHtml,
  getApplicantAddedEmailText,
} from "../../lib/applicant-added-email.js"
import type { ApplicantAddedEmailParams } from "../../lib/applicant-added-email.js"
import { db } from "../../db/index.js"
import { applicationTokenTable } from "../../db/schema.js"
import { generateToken, hashToken } from "../../lib/token.js"

// View + decline links live longer than confirm links: the candidate may
// open the "you've been added" email days later, and both actions must
// still be available. Each mint ROTATES the one live generation for its
// purpose (partial unique index on unclaimed rows): re-linking the
// application instantly invalidates every link from older emails —
// the newest email is the only one that works. Within one generation
// the view link stays reusable (each click re-issues the candidate
// session); decline stays single-use.
const VIEW_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000
const DECLINE_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000

// The candidate-facing link pair ANY application email may carry:
// view/edit (reusable within TTL) + decline (single-use cancel). Both
// rotate in place, so minting for a NEW email invalidates the links in
// every older one — "the newest email is the only one that works" is a
// feature here: a lost or superseded email stops being a live credential.
// Exported for the public confirm email (public.notify.ts), which sends
// the same pair to a self-applied candidate instead of the admin-link
// email below. Returns undefined per link when a mint fails — callers
// degrade to "email without that link", never to a failed send.
export async function mintCandidateLinks(
  applicationId: string
): Promise<{ viewUrl?: string; declineUrl?: string }> {
  return {
    viewUrl: await mintApplicationLink(applicationId, "view", VIEW_TOKEN_TTL_MS),
    declineUrl: await mintApplicationLink(
      applicationId,
      "decline",
      DECLINE_TOKEN_TTL_MS
    ),
  }
}

function buildFrontendBase(): string {
  return (
    process.env.FRONTEND_URL ??
    process.env.CORS_ORIGIN ??
    "http://localhost:3000"
  ).replace(/\/+$/, "")
}

async function mintApplicationLink(
  applicationId: string,
  purpose: "view" | "decline",
  ttlMs: number
): Promise<string | undefined> {
  try {
    // Rotation — the newest link email is the only one that works. The
    // partial unique index (application_id, purpose) WHERE used_at IS
    // NULL makes "one live generation" structural: with a live row
    // present this upsert ROTATES it in place (new hash, fresh expiry,
    // usedAt reset), so every hash from older emails matches nothing;
    // with no live row (used on decline / historical dead rows) it
    // inserts fresh while dead rows stay as history. One atomic
    // statement per purpose — no invalidation pass needed.
    const expiresAt = new Date(Date.now() + ttlMs).toISOString()
    const token = generateToken()
    await db
      .insert(applicationTokenTable)
      .values({
        applicationId,
        tokenHash: hashToken(token),
        purpose,
        expiresAt,
      })
      .onConflictDoUpdate({
        target: [
          applicationTokenTable.applicationId,
          applicationTokenTable.purpose,
        ],
        targetWhere: sql`used_at IS NULL`,
        set: { tokenHash: hashToken(token), expiresAt, usedAt: null },
      })
    const path = purpose === "view" ? "application" : "apply/decline"
    return `${buildFrontendBase()}/${path}/${token}`
  } catch (err) {
    console.error(`[application] ${purpose} token mint/rotate failed:`, err)
    return undefined
  }
}

export type ApplicantAddedSendParams = ApplicantAddedEmailParams & {
  recipient: string
}

export type ApplicantAddedSendResult =
  | { ok: true; emailId: string }
  | { ok: false; error: string; retryable: boolean }

// Sends one "you've been added" email. Never throws: the outbox worker
// needs a result it can persist, not an exception. `idempotencyKey` must be
// stable for the life of the outbox row so a retry cannot duplicate the
// email at Resend.
export async function sendApplicantAddedEmail(
  params: ApplicantAddedSendParams,
  idempotencyKey: string
): Promise<ApplicantAddedSendResult> {
  if (!resend) {
    return {
      ok: false,
      error: "RESEND_API_KEY missing",
      retryable: false,
    }
  }

  try {
    const from =
      process.env.MAGIC_LINK_FROM ?? "HireFlow <onboarding@resend.dev>"
    const { data, error } = await resend.emails.send(
      {
        from,
        to: [params.recipient],
        subject: `You've been added as an applicant for ${params.jobTitle}`,
        html: getApplicantAddedEmailHtml(params),
        text: getApplicantAddedEmailText(params),
      },
      { idempotencyKey }
    )
    if (error) {
      return {
        ok: false,
        error: `${error.name}: ${error.message}`,
        retryable: isRetryableSendError(error),
      }
    }
    return { ok: true, emailId: data.id }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      // Network failures are ambiguous: the request may have reached
      // Resend. The retry reuses the same idempotency key, so a duplicate
      // is impossible within Resend's idempotency window.
      retryable: true,
    }
  }
}

function isRetryableSendError(error: {
  name: string
  statusCode: number | null
}): boolean {
  // Quota exhaustion will not fix itself on a 15-minute retry schedule;
  // surface it as failed so the admin knows to resend later.
  if (
    error.name === "daily_quota_exceeded" ||
    error.name === "monthly_quota_exceeded"
  ) {
    return false
  }
  // A missing status is a transport-level failure.
  if (error.statusCode === null) return true
  // Rate limits and provider 5xx are transient.
  if (error.statusCode === 429 || error.statusCode >= 500) return true
  // Another request with the same idempotency key is still in flight;
  // retrying after a delay resolves to the original result.
  return error.name === "concurrent_idempotent_requests"
}
