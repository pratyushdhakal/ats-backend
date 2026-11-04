import { resend } from "../../lib/email.js"
import {
  getCandidateConfirmEmailHtml,
  getCandidateConfirmEmailText,
} from "../../lib/candidate-confirm-email.js"
import type { CandidateConfirmEmailParams } from "../../lib/candidate-confirm-email.js"
import { discardUnclaimedConfirmToken } from "./public.service.js"
import type { PublicApplyResult } from "./public.service.js"

function buildFrontendUrl(path: string): string {
  const frontend = (
    process.env.FRONTEND_URL ??
    process.env.CORS_ORIGIN ??
    "http://localhost:3000"
  ).replace(/\/+$/, "")
  return `${frontend}${path}`
}

type ConfirmEmailCandidate = { name: string; email: string }

// The single confirm-link sender. Called ONLY when a token was minted —
// see public.service.ts "minting is the email" rule: no mint, no email.
// Never throws; returns whether the send actually reached the provider
// cleanly, so undelivered mints can be discarded by the caller.
export async function sendConfirmEmail(
  candidate: ConfirmEmailCandidate,
  ctx: { jobTitle: string; organizationName: string; rawToken: string }
): Promise<boolean> {
  const params: CandidateConfirmEmailParams = {
    candidateName: candidate.name,
    jobTitle: ctx.jobTitle,
    organizationName: ctx.organizationName,
    confirmUrl: buildFrontendUrl(`/apply/${ctx.rawToken}`),
  }

  if (!resend) {
    console.error("[public] RESEND_API_KEY missing — confirm email skipped")
    return false
  }
  try {
    const from =
      process.env.MAGIC_LINK_FROM ?? "HireFlow <onboarding@resend.dev>"
    const { error } = await resend.emails.send({
      from,
      to: [candidate.email],
      subject: `Confirm your application for ${params.jobTitle}`,
      html: getCandidateConfirmEmailHtml(params),
      text: getCandidateConfirmEmailText(params),
    })
    if (error) {
      console.error("[public] confirm email failed:", error)
      return false
    }
    return true
  } catch (err) {
    console.error("[public] confirm email failed:", err)
    return false
  }
}

// Best-effort email sent AFTER the apply transaction commits (mirrors
// application.notify.ts). Never throws: a failed email must not rollback
// or gate the response. Returns { emailSent } — false ONLY when a minted
// confirm email failed to deliver, so the route can report it and the
// candidate can re-ask immediately instead of being told an email went
// out when it did not.
//   created + pending   -> confirmation link (24h contract from public.service.ts)
//   created + confirmed -> plain receipt, no link, no action
//   pending_refreshed / restarted -> confirm link iff a token was minted
//                          (in-window silent reuse carries none and stays
//                          silent — the live link IS the email in flight)
//   already_confirmed / declined -> nothing: repeat submits on a settled
//                          pair must not be repeatable mail sources
export async function notifyPublicApplication(
  outcome: PublicApplyResult,
  candidate: ConfirmEmailCandidate
): Promise<{ emailSent: boolean }> {
  if (
    outcome.outcome === "already_confirmed" ||
    outcome.outcome === "declined"
  ) {
    // Nothing owed on settled pairs; `emailSent` is not consumed here.
    return { emailSent: true }
  }
  // In-window silent reuse (pending_refreshed with no mint): the last
  // delivered email's link is still live — send nothing, and never let
  // this path count as a mail source.
  if (outcome.outcome === "pending_refreshed" && !outcome.confirmToken) {
    return { emailSent: true }
  }
  // Receipt only for the trusted-browser creation (no token exists to
  // confirm with). Every remaining arm here minted a token.
  if (outcome.outcome === "created" && !outcome.confirmToken) {
    if (!resend) return { emailSent: true }
    try {
      const from =
        process.env.MAGIC_LINK_FROM ?? "HireFlow <onboarding@resend.dev>"
      const subject = `We received your application for ${outcome.jobTitle}`
      const params: CandidateConfirmEmailParams = {
        candidateName: candidate.name,
        jobTitle: outcome.jobTitle,
        organizationName: outcome.organizationName,
      }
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
    // Nothing was minted, so a delivery failure here blocks nothing.
    return { emailSent: true }
  }

  let sent = false
  if (outcome.confirmToken) {
    sent = await sendConfirmEmail(candidate, {
      jobTitle: outcome.jobTitle,
      organizationName: outcome.organizationName,
      rawToken: outcome.confirmToken,
    })
  }

  if (!sent && outcome.confirmToken && outcome.applicationId) {
    // The raw link exists ONLY inside that failed email, so this confirm
    // row is dead weight: discard it while it's still unclaimed so no
    // silently-claimable row lingers and the next mint reflects a real
    // (re)send instead of an undelivered one.
    try {
      await discardUnclaimedConfirmToken(
        outcome.applicationId,
        outcome.confirmToken
      )
    } catch (err) {
      console.error(
        "[public] failed to discard the undelivered confirm token:",
        err
      )
    }
  }

  return { emailSent: sent }
}
