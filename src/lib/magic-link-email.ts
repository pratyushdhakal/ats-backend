export function getMagicLinkEmailHtml(url: string): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>Sign in to HireFlow</title>
</head>
<body style="margin: 0; background-color: #f3f4f6;">
<table width="100%" cellpadding="0" cellspacing="0" border="0">
<tr>
<td align="center" style="padding-top: 20px; padding-bottom: 20px;">
<table width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="background-color: #ffffff; max-width: 600px;">
<tr>
<td style="padding-top: 20px; padding-right: 20px; padding-bottom: 20px; padding-left: 20px; font-family: Arial, Helvetica, sans-serif;">
<p style="font-size: 24px; line-height: 32px; color: #1f2937; margin-top: 0; margin-bottom: 16px; font-family: Arial, Helvetica, sans-serif;">Sign in to HireFlow</p>
<p style="font-size: 16px; line-height: 24px; color: #1f2937; margin-top: 0; margin-bottom: 16px; font-family: Arial, Helvetica, sans-serif;">Click the button below to sign in to your account.</p>
<table cellpadding="0" cellspacing="0" border="0">
<tr>
<td bgcolor="#4f46e5" style="background-color: #4f46e5; border-radius: 6px;">
<a href="${url}" style="display: inline-block; padding-top: 12px; padding-right: 20px; padding-bottom: 12px; padding-left: 20px; font-size: 16px; line-height: 24px; color: #ffffff; text-decoration: none; font-family: Arial, Helvetica, sans-serif;">Sign in</a>
</td>
</tr>
</table>
<p style="font-size: 14px; line-height: 20px; color: #6b7280; margin-top: 16px; margin-bottom: 8px; font-family: Arial, Helvetica, sans-serif;">If you didn&apos;t request this, you can safely ignore this email.</p>
<p style="font-size: 14px; line-height: 20px; color: #6b7280; margin-top: 0; margin-bottom: 0; font-family: Arial, Helvetica, sans-serif;">This link will expire in 15 minutes.</p>
</td>
</tr>
</table>
</td>
</tr>
</table>
</body>
</html>`
}

export function getMagicLinkEmailText(url: string): string {
  return `Sign in to HireFlow\n\nClick the link below to sign in:\n${url}\n\nIf you didn't request this, ignore this email. Link expires in 15 minutes.`
}
