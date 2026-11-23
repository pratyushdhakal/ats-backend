export type ApplicationStatusEmailVariant = "pending" | "expired" | "declined"

export type ApplicationStatusEmailParams = {
  candidateName: string
  jobTitle: string
  organizationName: string
  variant: ApplicationStatusEmailVariant
  /**
   * Reusable (within TTL) "View / edit application" link. Optional because
   * the token insert is best-effort (application.notify.ts): a failed insert
   * still sends the email, just without the button.
   */
  viewUrl?: string
  /**
   * Single-use "I didn't apply — cancel this application" link. Same
   * best-effort rules.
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

// Why the candidate is getting this email. The actor (organizationName) is
// in the first sentence on purpose: it answers "who did this?" before the
// candidate has to ask.
export function getApplicationStatusEmailSubject(
  params: ApplicationStatusEmailParams
): string {
  switch (params.variant) {
    case "pending":
      return `Your application for ${params.jobTitle} is now active`
    case "expired":
      return `Your application for ${params.jobTitle} is active again`
    case "declined":
      return `Your application for ${params.jobTitle} was reopened`
  }
}

function getBodyHtml(params: ApplicationStatusEmailParams): string {
  const candidateName = escapeHtml(params.candidateName)
  const jobTitle = escapeHtml(params.jobTitle)
  const organizationName = escapeHtml(params.organizationName)
  switch (params.variant) {
    case "pending":
      return `Hi ${candidateName}, your application for <strong>${jobTitle}</strong> at ${organizationName} is now active. You can review or update your details with the button below (works for 7 days).`
    case "expired":
      return `Hi ${candidateName}, ${organizationName} has reactivated your application for <strong>${jobTitle}</strong>. It's active again — you can review or update your details with the button below (works for 7 days).`
    case "declined":
      return `Hi ${candidateName}, ${organizationName} reopened your application for <strong>${jobTitle}</strong>. Nothing is needed from you — you can review it below, or cancel it again if you're still not interested.`
  }
}

function getBodyText(params: ApplicationStatusEmailParams): string {
  const { candidateName, jobTitle, organizationName } = params
  switch (params.variant) {
    case "pending":
      return `Hi ${candidateName}, your application for ${jobTitle} at ${organizationName} is now active. You can review or update your details here (works for 7 days):`
    case "expired":
      return `Hi ${candidateName}, ${organizationName} has reactivated your application for ${jobTitle}. It's active again — you can review or update your details here (works for 7 days):`
    case "declined":
      return `Hi ${candidateName}, ${organizationName} reopened your application for ${jobTitle}. Nothing is needed from you — you can review it here, or cancel it again if you're still not interested:`
  }
}

function getButtonLabel(params: ApplicationStatusEmailParams): string {
  return params.variant === "declined"
    ? "View application"
    : "View / edit application"
}

function getDeclineLead(params: ApplicationStatusEmailParams): string {
  return params.variant === "declined"
    ? "Changed your mind?"
    : "Didn't apply for this?"
}

// Same visual language as applicant-added-email.ts: flat white card, 24px
// heading, 16px body, ONE indigo button, gray helper text. The decline
// action stays a plain text link — a second colored button fights with the
// primary CTA.
export function getApplicationStatusEmailHtml(
  params: ApplicationStatusEmailParams
): string {
  const viewUrl = params.viewUrl ? escapeHtml(params.viewUrl) : null
  const declineUrl = params.declineUrl ? escapeHtml(params.declineUrl) : null
  const heading = escapeHtml(getApplicationStatusEmailSubject(params))
  const body = getBodyHtml(params)
  const buttonLabel = getButtonLabel(params)
  const declineLead = getDeclineLead(params)

  const button = viewUrl
    ? `<table cellpadding="0" cellspacing="0" border="0">
<tr>
<td bgcolor="#4f46e5" style="background-color: #4f46e5; border-radius: 6px;">
<a href="${viewUrl}" style="display: inline-block; padding: 12px 20px; font-size: 16px; line-height: 24px; color: #ffffff; text-decoration: none;">${buttonLabel}</a>
</td>
</tr>
</table>`
    : ""

  const decline = declineUrl
    ? `<p style="font-size: 14px; line-height: 20px; color: #6b7280; margin: 16px 0 0;">${declineLead} <a href="${declineUrl}" style="color: #dc2626;">Cancel this application</a>.</p>`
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

export function getApplicationStatusEmailText(
  params: ApplicationStatusEmailParams
): string {
  const { viewUrl, declineUrl } = params
  const lines = [getApplicationStatusEmailSubject(params), "", getBodyText(params)]
  if (viewUrl) lines.push(viewUrl)
  if (declineUrl) {
    lines.push("", `${getDeclineLead(params)} Cancel this application:`)
    lines.push(declineUrl)
  }
  return lines.join("\n")
}
