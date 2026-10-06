import { resend } from "../../lib/email.js"
import {
  getApplicantAddedEmailHtml,
  getApplicantAddedEmailText,
} from "../../lib/applicant-added-email.js"
import type { CreatedApplication } from "./application.service.js"

function buildFrontendHomeUrl(): string {
  const frontend = (
    process.env.FRONTEND_URL ??
    process.env.CORS_ORIGIN ??
    "http://localhost:3000"
  ).replace(/\/+$/, "")
  // Generic home link for now. TODO(frontend): point at the real
  // application page once it exists (org-scoped, e.g. `/:slug/applications`).
  return `${frontend}/`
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
    const params = {
      candidateName: application.candidate.name,
      jobTitle: application.job.title,
      organizationName,
      editUrl: buildFrontendHomeUrl(),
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
