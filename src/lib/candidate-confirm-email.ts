export type CandidateConfirmEmailParams = {
  candidateName: string
  jobTitle: string
  organizationName: string
  // Present when an email check is still needed (pending path); absent
  // when a proven browser applied straight to "confirmed".
  confirmUrl?: string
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
</table>
<p style="font-size: 14px; line-height: 20px; color: #6b7280; margin: 16px 0 0;">If the button doesn't work, open this link:<br><a href="${confirmUrl}">${confirmUrl}</a></p>`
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
<p style="font-size: 14px; line-height: 20px; color: #6b7280; margin: 16px 0 0;">Applied by mistake or have questions? Reply to this email and mention ${organizationName}.</p>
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
  if (confirmUrl) {
    return `Confirm your application for ${jobTitle}\n\nYou applied for ${jobTitle} at ${organizationName}. Confirm your email address below within 24 hours so the team can start reviewing your application:\n${confirmUrl}\n\nApplied by mistake or have questions? Reply to this email and mention ${organizationName}.`
  }
  return `We received your application for ${jobTitle}\n\nHi ${candidateName}, your application for ${jobTitle} at ${organizationName} is in and already confirmed — since we recognized you, no email check was needed.\n\nApplied by mistake or have questions? Reply to this email and mention ${organizationName}.`
}
