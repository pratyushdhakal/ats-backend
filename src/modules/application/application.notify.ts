import { sql } from "drizzle-orm"
import { resend } from "../../lib/email.js"
import {
  getApplicantAddedEmailHtml,
  getApplicantAddedEmailText,
} from "../../lib/applicant-added-email.js"
import type { ApplicantAddedEmailParams } from "../../lib/applicant-added-email.js"
import {
  getApplicationStatusEmailHtml,
  getApplicationStatusEmailSubject,
  getApplicationStatusEmailText,
  type ApplicationStatusEmailParams,
} from "../../lib/application-status-email.js"
import { db } from "../../db/index.js"
import { applicationTokenTable } from "../../db/schema.js"
import { generateToken, hashToken } from "../../lib/token.js"
import type { CreatedApplication } from "./application.service.js"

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

// Best-effort notify sent AFTER the transaction commits. Never throws:
// a failed email must not rollback or gate the already-created 201.
export async function notifyCandidateApplicationCreated(
  application: NonNullable<CreatedApplication>,
  organizationName: string
): Promise<void> {
  if (!resend) {
    console.error("[application] RESEND_API_KEY missing — notify skipped")
    return
  }
  try {
    const { viewUrl, declineUrl } = await mintCandidateLinks(application.id)
    const candidateName = application.candidate.name
    const jobTitle = application.job.title
    const from = process.env.MAGIC_LINK_FROM ?? "HireFlow <onboarding@resend.dev>"

    // A promoted pair gets status copy ("now active", "active again",
    // "was reopened"); a brand-new admin link keeps the original "you've
    // been added" email. Both carry the same freshly minted links.
    let subject: string
    let html: string
    let text: string
    if (application.promotedFrom) {
      const params: ApplicationStatusEmailParams = {
        candidateName,
        jobTitle,
        organizationName,
        viewUrl,
        declineUrl,
        variant: application.promotedFrom,
      }
      subject = getApplicationStatusEmailSubject(params)
      html = getApplicationStatusEmailHtml(params)
      text = getApplicationStatusEmailText(params)
    } else {
      const params: ApplicantAddedEmailParams = {
        candidateName,
        jobTitle,
        organizationName,
        viewUrl,
        declineUrl,
      }
      subject = `You've been added as an applicant for ${jobTitle}`
      html = getApplicantAddedEmailHtml(params)
      text = getApplicantAddedEmailText(params)
    }

    const { error } = await resend.emails.send({
      from,
      to: [application.candidate.email],
      subject,
      html,
      text,
    })
    if (error) console.error("[application] notify email failed:", error)
  } catch (err) {
    console.error("[application] notify email failed:", err)
  }
}
