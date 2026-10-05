export type ApplicantAddedEmailParams = {
  candidateName: string
  jobTitle: string
  organizationName: string
  editUrl: string
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export function getApplicantAddedEmailHtml(params: ApplicantAddedEmailParams): string {
  const candidateName = escapeHtml(params.candidateName)
  const jobTitle = escapeHtml(params.jobTitle)
  const organizationName = escapeHtml(params.organizationName)
  const { editUrl } = params

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>Added as applicant for ${jobTitle}</title>
</head>
<body style="margin: 0; background-color: #f3f4f6;">
<table width="100%" cellpadding="0" cellspacing="0" border="0">
<tr>
<td align="center" style="padding-top: 20px; padding-bottom: 20px;">
<table width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="background-color: #ffffff; max-width: 600px;">
<tr>
<td style="padding: 20px; font-family: Arial, Helvetica, sans-serif;">
<p style="font-size: 24px; line-height: 32px; color: #1f2937; margin: 0 0 16px;">You've been added as an applicant for ${jobTitle}</p>
<p style="font-size: 16px; line-height: 24px; color: #1f2937; margin: 0 0 16px;">Hi ${candidateName},</p>
<p style="font-size: 16px; line-height: 24px; color: #1f2937; margin: 0 0 16px;">${organizationName} added you as an applicant for <strong>${jobTitle}</strong>. You're already confirmed — no further action is needed, but you can review or update your details below.</p>
<table cellpadding="0" cellspacing="0" border="0">
<tr>
<td bgcolor="#4f46e5" style="background-color: #4f46e5; border-radius: 6px;">
<a href="${editUrl}" style="display: inline-block; padding: 12px 20px; font-size: 16px; line-height: 24px; color: #ffffff; text-decoration: none;">View / edit application</a>
</td>
</tr>
</table>
<p style="font-size: 14px; line-height: 20px; color: #6b7280; margin: 16px 0 0;">If the button doesn't work, open this link:<br><a href="${editUrl}">${editUrl}</a></p>
</td>
</tr>
</table>
</td>
</tr>
</table>
</body>
</html>`
}

export function getApplicantAddedEmailText(params: ApplicantAddedEmailParams): string {
  const { candidateName, jobTitle, organizationName, editUrl } = params
  return `You've been added as an applicant for ${jobTitle}\n\nHi ${candidateName},\n\n${organizationName} added you as an applicant for ${jobTitle}. You're already confirmed — no further action is needed, but you can review or update your details here:\n${editUrl}`
}
