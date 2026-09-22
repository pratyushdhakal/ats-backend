import { Resend } from "resend";
const key = process.env.RESEND_API_KEY;
if (!key) {
    console.error("[resend] RESEND_API_KEY missing — email sending disabled");
}
export const resend = key ? new Resend(key) : null;
