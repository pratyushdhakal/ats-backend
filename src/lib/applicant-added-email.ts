export type ApplicantAddedEmailParams = {
  candidateName: string
  jobTitle: string
  organizationName: string
  /**
   * Reusable (within TTL) "View / edit application" link. Optional because
   * the token insert is best-effort (application.notify.ts): a failed
   * insert still sends the email, just without the button.
   */
  viewUrl?: string
  /**
   * Single-use "I didn't apply — cancel this application" link. Same best-effort rules.
   */
  declineUrl?: string
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

// Same visual language as candidate-confirm-email.ts: flat white card,
// 24px heading, 16px body, ONE indigo button, gray helper text. The
// decline action stays as a plain text link — a second colored button
// fights with the primary CTA.
export function getApplicantAddedEmailHtml(
  params: ApplicantAddedEmailParams
): string {
  const candidateName = escapeHtml(params.candidateName)
  const jobTitle = escapeHtml(params.jobTitle)
  const organizationName = escapeHtml(params.organizationName)
  const viewUrl = params.viewUrl ? escapeHtml(params.viewUrl) : null
  const declineUrl = params.declineUrl ? escapeHtml(params.declineUrl) : null

  const heading = `You've been added as an applicant for ${jobTitle}`
  const body = `Hi ${candidateName}, ${organizationName} added you as an applicant for <strong>${jobTitle}</strong>. You're already in their pipeline — no action is needed, but you can review your details or make changes with the button below (works for 7 days).`

  const button = viewUrl
    ? `<table cellpadding="0" cellspacing="0" border="0">
<tr>
<td bgcolor="#4f46e5" style="background-color: #4f46e5; border-radius: 6px;">
<a href="${viewUrl}" style="display: inline-block; padding: 12px 20px; font-size: 16px; line-height: 24px; color: #ffffff; text-decoration: none;">View / edit application</a>
</td>
</tr>
</table>`
    : ""

  const decline = declineUrl
    ? `<p style="font-size: 14px; line-height: 20px; color: #6b7280; margin: 16px 0 0;">Didn't apply for this? <a href="${declineUrl}" style="color: #dc2626;">Cancel this application</a>.</p>`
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
${decline}
</td>
</tr>
</table>
</td>
</tr>
</table>
</body>
</html>`
}

export function getApplicantAddedEmailText(
  params: ApplicantAddedEmailParams
): string {
  const { candidateName, jobTitle, organizationName, viewUrl, declineUrl } =
    params
  const lines = [
    `You've been added as an applicant for ${jobTitle}`,
    "",
    `Hi ${candidateName}, ${organizationName} added you as an applicant for ${jobTitle}. You're already in their pipeline — no action is needed, but you can review or update your details here (works for 7 days):`,
  ]
  if (viewUrl) lines.push(viewUrl)
  if (declineUrl) lines.push("", `Didn't apply for this? Cancel this application:`)
  if (declineUrl) lines.push(declineUrl)
  return lines.join("\n")
}
