import { resend } from "../../lib/email.js"
import {
  getCandidateConfirmEmailHtml,
  getCandidateConfirmEmailText,
} from "../../lib/candidate-confirm-email.js"
import type { CandidateConfirmEmailParams } from "../../lib/candidate-confirm-email.js"
import { mintCandidateLinks } from "../application/application.notify.js"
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
  ctx: {
    jobTitle: string
    organizationName: string
    rawToken: string
    // Lets the same email carry the view/edit + cancel links minted for
    // this application (one email, three links). Absent = confirm-only.
    applicationId?: string
  }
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
    // Mint the candidate links BEFORE sending, so the email that leaves
    // is the one whose links work (rotation: newest email wins). Guarded
    // on applicationId and deliberately AFTER the resend check — a
    // missing key must not leave dead token rows behind. A failed mint
    // just drops that link from this email; it never fails the send.
    if (ctx.applicationId) {
      const links = await mintCandidateLinks(ctx.applicationId)
      params.viewUrl = links.viewUrl
      params.declineUrl = links.declineUrl
    }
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

// The plain receipt — "we received your application" — for an
// application that is ALREADY confirmed, so there is no link left to
// confirm. Only the trusted-browser apply owes it: that browser already
// proved the email, so the row was born `confirmed` and no confirm
// email exists. The emailed-link confirm deliberately sends no receipt —
// the candidate already gets the on-screen confirmation, and an extra
// email per confirmation is pure cost.
//
// It still mints the view/cancel links: the receipt is the only email
// that path gets, and the row is already `confirmed`, so both links
// work immediately. Never throws — a failed receipt must not break the
// response that triggered it.
export async function sendApplicationReceipt(
  candidate: ConfirmEmailCandidate,
  ctx: {
    jobTitle: string
    organizationName: string
    // Absent = the receipt carries no links (a degraded send, never a
    // failed one).
    applicationId?: string
  }
): Promise<boolean> {
  if (!resend) {
    console.error("[public] RESEND_API_KEY missing — receipt skipped")
    return false
  }
  try {
    let viewUrl: string | undefined
    let declineUrl: string | undefined
    if (ctx.applicationId) {
      const links = await mintCandidateLinks(ctx.applicationId)
      viewUrl = links.viewUrl
      declineUrl = links.declineUrl
    }
    const from =
      process.env.MAGIC_LINK_FROM ?? "HireFlow <onboarding@resend.dev>"
    const subject = `We received your application for ${ctx.jobTitle}`
    const params: CandidateConfirmEmailParams = {
      candidateName: candidate.name,
      jobTitle: ctx.jobTitle,
      organizationName: ctx.organizationName,
      viewUrl,
      declineUrl,
    }
    const { error } = await resend.emails.send({
      from,
      to: [candidate.email],
      subject,
      html: getCandidateConfirmEmailHtml(params),
      text: getCandidateConfirmEmailText(params),
    })
    if (error) {
      console.error("[public] receipt email failed:", error)
      return false
    }
    return true
  } catch (err) {
    console.error("[public] receipt email failed:", err)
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
//   created + confirmed -> receipt + view/cancel links (no confirm token
//                          exists, and the row is already confirmed, so
//                          both links work immediately)
//   pending_refreshed / restarted -> confirm link iff a token was minted
//                          (in-window silent reuse carries none and stays
//                          silent — the live link IS the email in flight)
//   already_confirmed / declined -> nothing: repeat submits on a settled
//                          pair must not be repeatable mail sources
export async function notifyPublicApplication(
  outcome: PublicApplyResult,
  candidate: ConfirmEmailCandidate
): Promise<{ emailSent: boolean }> {
  // Rejected before any write; the route answers 400 without notifying.
  if (outcome.outcome === "invalid_resume") {
    return { emailSent: true }
  }

  if (
    outcome.outcome === "already_confirmed" ||
    outcome.outcome === "declined"
  ) {
    // Nothing owed on settled pairs; `emailSent` is not consumed here.
    return { emailSent: true }
  }

  // Receipt for an existing pair that just transitioned to confirmed via a
  // trusted session (P7 / P9 / P11). No confirm token exists — the browser
  // already proved the email — so we send a plain receipt with view/cancel
  // links instead of a confirm-link email.
  if (outcome.outcome === "confirmed_instantly") {
    await sendApplicationReceipt(candidate, {
      jobTitle: outcome.jobTitle,
      organizationName: outcome.organizationName,
      applicationId: outcome.applicationId,
    })
    return { emailSent: true }
  }
  // In-window silent reuse (pending_refreshed with no mint): the last
  // delivered email's link is still live — send nothing, and never let
  // this path count as a mail source.
  if (outcome.outcome === "pending_refreshed" && !outcome.confirmToken) {
    return { emailSent: true }
  }
  // Receipt only for the trusted-browser creation (no token exists to
  // confirm with). It still mints view/cancel links: a trusted apply
  // gets NO other email, and the row is already `confirmed` there, so
  // every link works immediately. Every remaining arm here minted a token.
  if (outcome.outcome === "created" && !outcome.confirmToken) {
    await sendApplicationReceipt(candidate, {
      jobTitle: outcome.jobTitle,
      organizationName: outcome.organizationName,
      applicationId: outcome.applicationId,
    })
    // No confirm token exists to discard here, so a delivery failure
    // blocks nothing. The view/cancel raws minted above only ever lived
    // inside this failed email — nobody can claim them, and the next
    // send's mint rotates them away.
    return { emailSent: true }
  }

  let sent = false
  if (outcome.confirmToken) {
    sent = await sendConfirmEmail(candidate, {
      jobTitle: outcome.jobTitle,
      organizationName: outcome.organizationName,
      rawToken: outcome.confirmToken,
      applicationId: outcome.applicationId,
    })
  }

  if (!sent && outcome.confirmToken && outcome.applicationId) {
    // The raw link exists ONLY inside that failed email, so this confirm
    // row is dead weight: discard it while it's still unclaimed so no
    // silently-claimable row lingers and the next mint reflects a real
    // (re)send instead of an undelivered one. (View/cancel rows minted in
    // the same send need no discard — their raws died with the email too.)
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
