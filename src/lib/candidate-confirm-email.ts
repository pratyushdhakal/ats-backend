export type CandidateConfirmEmailParams = {
  candidateName: string
  jobTitle: string
  organizationName: string
  // Present when an email check is still needed (pending path); absent
  // when a proven browser applied straight to "confirmed".
  confirmUrl?: string
  // Candidate links minted for this application alongside the confirm
  // token (public.notify.ts): view/edit is the reusable 7-day link that
  // opens the review page, decline is the single-use "cancel" link.
  // Absent when no application row was available (or a mint failed) —
  // the confirm button still ships alone.
  viewUrl?: string
  declineUrl?: string
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export function getCandidateConfirmEmailHtml(
  params: CandidateConfirmEmailParams
): string {
  const candidateName = escapeHtml(params.candidateName)
  const jobTitle = escapeHtml(params.jobTitle)
  const organizationName = escapeHtml(params.organizationName)
  const { confirmUrl } = params

  const heading = confirmUrl
    ? `Confirm your application for ${jobTitle}`
    : `We received your application for ${jobTitle}`
  const body = confirmUrl
    ? `You applied for <strong>${jobTitle}</strong> at ${organizationName}. Confirm your email address below within 24 hours so the team can start reviewing your application — nothing is sent or shared before you do.`
    : `Hi ${candidateName}, your application for <strong>${jobTitle}</strong> at ${organizationName} is in and already confirmed — since we recognized you, no email check was needed.`

  const button = confirmUrl
    ? `<table cellpadding="0" cellspacing="0" border="0">
<tr>
<td bgcolor="#4f46e5" style="background-color: #4f46e5; border-radius: 6px;">
<a href="${confirmUrl}" style="display: inline-block; padding: 12px 20px; font-size: 16px; line-height: 24px; color: #ffffff; text-decoration: none;">Confirm your application</a>
</td>
</tr>
</table>`
    : ""

  // Secondary row — plain text links, never a second colored button (one
  // primary action per email, same rule as applicant-added-email.ts).
  // "View or edit" is the reusable link into the review page; "Cancel" is
  // the single-use withdraw. Rendered only when at least one link was
  // minted, so a confirm-only email keeps its single-CTA look.
  const links: string[] = []
  if (params.viewUrl) {
    links.push(
      `<a href="${escapeHtml(params.viewUrl)}" style="color: #4f46e5; text-decoration: none;">View or edit your application</a>`
    )
  }
  if (params.declineUrl) {
    links.push(
      `<a href="${escapeHtml(params.declineUrl)}" style="color: #dc2626; text-decoration: none;">Cancel my application</a>`
    )
  }
  const secondary = links.length
    ? `<p style="font-size: 14px; line-height: 22px; color: #6b7280; margin: 20px 0 0;">${links.join(
        `<span style="color: #d1d5db;"> &middot; </span>`
      )}</p>`
    : ""

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>${heading}</title>
</head>
<body style="margin: 0; background-color: #f3f4f6;">
<table width="100%" cellpadding="0" cellspacing="0" border="0">
<tr>
<td align="center" style="padding-top: 20px; padding-bottom: 20px;">
<table width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="background-color: #ffffff; max-width: 600px;">
<tr>
<td style="padding: 20px; font-family: Arial, Helvetica, sans-serif;">
<p style="font-size: 24px; line-height: 32px; color: #1f2937; margin: 0 0 16px;">${heading}</p>
<p style="font-size: 16px; line-height: 24px; color: #1f2937; margin: 0 0 16px;">${body}</p>
${button}
${secondary}
</td>
</tr>
</table>
</td>
</tr>
</table>
</body>
</html>`
}

export function getCandidateConfirmEmailText(
  params: CandidateConfirmEmailParams
): string {
  const { candidateName, jobTitle, organizationName, confirmUrl } = params
  const lines: string[] = confirmUrl
    ? [
        `Confirm your application for ${jobTitle}`,
        "",
        `You applied for ${jobTitle} at ${organizationName}. Confirm your email address below within 24 hours so the team can start reviewing your application:`,
        confirmUrl,
      ]
    : [
        `We received your application for ${jobTitle}`,
        "",
        `Hi ${candidateName}, your application for ${jobTitle} at ${organizationName} is in and already confirmed — since we recognized you, no email check was needed.`,
      ]
  // Same two links as the HTML version, plain text.
  if (params.viewUrl) {
    lines.push("", `View or edit your application: ${params.viewUrl}`)
  }
  if (params.declineUrl) {
    lines.push("", `Cancel my application: ${params.declineUrl}`)
  }
  return lines.join("\n")
}
