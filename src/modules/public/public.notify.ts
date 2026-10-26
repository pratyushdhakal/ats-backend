import { resend } from "../../lib/email.js"
import {
  getCandidateConfirmEmailHtml,
  getCandidateConfirmEmailText,
} from "../../lib/candidate-confirm-email.js"
import type { CandidateConfirmEmailParams } from "../../lib/candidate-confirm-email.js"
import type { PublicApplyResult } from "./public.service.js"

function buildFrontendUrl(path: string): string {
  const frontend = (
    process.env.FRONTEND_URL ??
    process.env.CORS_ORIGIN ??
    "http://localhost:3000"
  ).replace(/\/+$/, "")
  return `${frontend}${path}`
}

// Best-effort email sent AFTER the apply transaction commits (mirrors
// application.notify.ts). Never throws: a failed email must not rollback
// or gate the already-created 201.
//   pending  -> confirmation link (24h contract from public.service.ts)
//   confirmed -> plain receipt, no link, no action
export async function notifyPublicApplication(
  outcome: PublicApplyResult,
  candidate: { name: string; email: string }
): Promise<void> {
  const params: CandidateConfirmEmailParams = {
    candidateName: candidate.name,
    jobTitle: outcome.jobTitle,
    organizationName: outcome.organizationName,
    ...(outcome.confirmToken && {
      confirmUrl: buildFrontendUrl(`/apply/${outcome.confirmToken}`),
    }),
  }

  if (!resend) {
    console.error("[public] RESEND_API_KEY missing — apply email skipped")
    return
  }
  try {
    const from =
      process.env.MAGIC_LINK_FROM ?? "HireFlow <onboarding@resend.dev>"
    const subject = params.confirmUrl
      ? `Confirm your application for ${params.jobTitle}`
      : `We received your application for ${params.jobTitle}`
    const { error } = await resend.emails.send({
      from,
      to: [candidate.email],
      subject,
      html: getCandidateConfirmEmailHtml(params),
      text: getCandidateConfirmEmailText(params),
    })
    if (error) console.error("[public] apply email failed:", error)
  } catch (err) {
    console.error("[public] apply email failed:", err)
  }
}
