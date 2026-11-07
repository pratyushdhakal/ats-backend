import { resend } from "../../lib/email.js"
import {
  getApplicantAddedEmailHtml,
  getApplicantAddedEmailText,
} from "../../lib/applicant-added-email.js"
import type { ApplicantAddedEmailParams } from "../../lib/applicant-added-email.js"
import { db } from "../../db/index.js"
import { applicationTokenTable } from "../../db/schema.js"
import { generateToken, hashToken } from "../../lib/token.js"
import type { CreatedApplication } from "./application.service.js"

// View + decline links live longer than confirm links: the candidate may
// open the "you've been added" email days later, and both actions must
// still be available. View tokens are REUSABLE within their TTL (each
// click re-issues the candidate session); decline stays single-use.
const VIEW_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000
const DECLINE_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000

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
    const token = generateToken()
    await db.insert(applicationTokenTable).values({
      applicationId,
      tokenHash: hashToken(token),
      purpose,
      expiresAt: new Date(Date.now() + ttlMs).toISOString(),
    })
    const path = purpose === "view" ? "application" : "apply/decline"
    return `${buildFrontendBase()}/${path}/${token}`
  } catch (err) {
    console.error(`[application] ${purpose} token insert failed:`, err)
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
    const params: ApplicantAddedEmailParams = {
      candidateName: application.candidate.name,
      jobTitle: application.job.title,
      organizationName,
      viewUrl: await mintApplicationLink(application.id, "view", VIEW_TOKEN_TTL_MS),
      declineUrl: await mintApplicationLink(application.id, "decline", DECLINE_TOKEN_TTL_MS),
    }
    const from = process.env.MAGIC_LINK_FROM ?? "HireFlow <onboarding@resend.dev>"
    const { error } = await resend.emails.send({
      from,
      to: [application.candidate.email],
      subject: `You've been added as an applicant for ${application.job.title}`,
      html: getApplicantAddedEmailHtml(params),
      text: getApplicantAddedEmailText(params),
    })
    if (error) console.error("[application] notify email failed:", error)
  } catch (err) {
    console.error("[application] notify email failed:", err)
  }
}
