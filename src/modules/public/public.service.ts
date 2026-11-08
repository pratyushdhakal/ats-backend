import { and, desc, eq, gt, isNull, sql } from "drizzle-orm"
import { db } from "../../db/index.js"
import {
  applicationTable,
  applicationTokenTable,
  candidateSessionTable,
  candidateTable,
  jobTable,
  organizationTable,
} from "../../db/schema.js"
import { generateToken, hashToken } from "../../lib/token.js"
import type {
  CandidateApplicationUpdateInput,
  PublicApplyInput,
} from "./public.schema.js"

// ---------------------------------------------------------------
// Public apply flow — the no-login candidate journey.
//
// Trust model ("did the person behind this browser prove they own the
// email?"):
//   1. First submit from an unknown browser -> application stays
//      `pending` and one ApplicationToken is issued; the RAW token
//      exists only inside the emailed link, the DB stores sha256.
//   2. Clicking the link (24h, single use) -> the linked pending
//      application flips to `confirmed` and a CandidateSession row is
//      created; its RAW token is set as an httpOnly cookie.
//   3. The next submit from a browser holding a valid session cookie
//      skips the email step entirely (straight to `confirmed`) and
//      slides the session forward: expiry = now + 90d again.
//
// ---------------------------------------------------------------
// CONFIRM-EMAIL COOLDOWN — the one server-side rate limit on public
// emails, anchored to the LIVE confirm token's createdAt:
//
//   * every token row that SURVIVED post-commit is a DELIVERED email
//     (the notify layer discards mints whose send failed), so a
//     surviving unclaimed + unexpired token IS "the last email went
//     out at T and its link is still live";
//   * inside CONFIRM_RESEND_COOLDOWN_MS from T, resubmits/reseands
//     reuse that link silently (no mint, no email) or get the
//     remaining window back for the countdown;
//   * past T + window (or nothing live — failed last send, expired
//     link), the next submit/resend mints + emails afresh, restarting
//     the window on delivery.
//
// Enforcement is 100% server-side; clients only ever render numbers
// the server hands them. Tune the limit by editing this one constant.
// ---------------------------------------------------------------
const CONFIRM_RESEND_COOLDOWN_MS = 60 * 60 * 1000
const CONFIRM_TOKEN_TTL_MS = 24 * 60 * 60 * 1000
const CANDIDATE_SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000

export const CANDIDATE_SESSION_TTL_SECONDS = Math.floor(
  CANDIDATE_SESSION_TTL_MS / 1000
)

// ---------------------------------------------------------------
// Job preview for the public form. Only `active` + `isPublic` jobs are
// reachable by slug — drafts and closed postings 404 here.
// `organizationId` rides along for the apply flow's candidate lookup and
// is stripped by the route before the preview reaches the client.
// ---------------------------------------------------------------
export type PublicJobPreview = {
  id: string
  title: string
  description: string | null
  location: string | null
  workType: string
  organizationName: string
}

const jobPreviewColumns = {
  id: jobTable.id,
  title: jobTable.title,
  description: jobTable.description,
  location: jobTable.location,
  workType: jobTable.workType,
  organizationName: organizationTable.name,
  organizationId: jobTable.organizationId,
}

const activePublicJobFilter = (slugColumn: string) =>
  and(
    eq(jobTable.publicSlug, slugColumn),
    eq(jobTable.status, "active"),
    eq(jobTable.isPublic, true)
  )

export type PublicJobRow = PublicJobPreview & { organizationId: string }

export async function getPublicJobBySlug(
  slug: string
): Promise<PublicJobRow | null> {
  const [job] = await db
    .select(jobPreviewColumns)
    .from(jobTable)
    .innerJoin(
      organizationTable,
      eq(jobTable.organizationId, organizationTable.id)
    )
    .where(activePublicJobFilter(slug))
    .limit(1)
  return job ?? null
}

// ---------------------------------------------------------------
// POST /jobs/:slug/apply — one row per (job, candidate), trusted
// browsers skip the email step. The DUPLICATE pair is a first-class
// outcome instead of an error (the only remaining 409 is the rare
// first-apply race caught by the route):
//
//   no pair            -> create (pending + confirm email | trusted-confirmed)
//   pending            -> "continue": snapshot updated in place when the
//                         resubmit differs; a LIVE confirm link is reused
//                         (repeat submits never email — the minting-is-
//                         the-email rule), a DEAD link is replaced and
//                         re-emailed. A trusted session on a pending pair
//                         upgrades it to confirmed with no email at all.
//   confirmed          -> "already in": reply, no writes
//   declined           -> "withdrew": locked (admin re-link is the unlock)
//   expired (swept)    -> "restart": recycle the row back to pending with
//                         the fresh submission and a new confirm token
// ---------------------------------------------------------------
export type PublicApplyResult =
  | {
      outcome: "created"
      status: "confirmed" | "pending"
      jobTitle: string
      organizationName: string
      // RAW token — present iff a confirm email must go out (see the
      // minting-is-the-email rule above and in notify).
      confirmToken?: string
      // Server-truth resend window (seconds) for the pending panel's
      // button: full window right after a mint, remaining on silent
      // reuse. Absent on confirmed creations (no email contract).
      resendCooldownSeconds?: number
      // Internal, never serialized: lets notify discard the mint if the
      // confirm email failed to deliver (an undeliverable raw link must
      // not survive as a silently claimable row).
      applicationId?: string
    }
  | {
      outcome: "pending_refreshed"
      status: "pending"
      snapshotChanged: boolean
      jobTitle: string
      organizationName: string
      // Present ONLY when a mint happened (window over / nothing live) —
      // then the confirm email goes out with this submit and the pair's
      // previous link is invalidated. Absent on the silent in-window
      // reuse path, where the emailed link still stands.
      confirmToken?: string
      // Full window after a mint, remaining on silent reuse. Present on
      // every pending_refreshed.
      resendCooldownSeconds?: number
      // Internal, never serialized — see the created arm.
      applicationId?: string
    }
  | {
      outcome: "restarted"
      status: "pending"
      jobTitle: string
      organizationName: string
      confirmToken: string
      // Full window — a restart always mints + emails (an expired link
      // is by definition outside any cooldown window).
      resendCooldownSeconds?: number
      // Internal, never serialized — see the created arm.
      applicationId?: string
    }
  | {
      outcome: "already_confirmed"
      status: "confirmed"
      jobTitle: string
      organizationName: string
    }
  | {
      outcome: "declined"
      status: "declined"
      jobTitle: string
      organizationName: string
    }

export async function applyToPublicJob(
  slug: string,
  input: PublicApplyInput,
  sessionCookieToken?: string
): Promise<PublicApplyResult | null> {
  return db.transaction(async (tx) => {
    const [job] = await tx
      .select(jobPreviewColumns)
      .from(jobTable)
      .innerJoin(
        organizationTable,
        eq(jobTable.organizationId, organizationTable.id)
      )
      .where(activePublicJobFilter(slug))
      .limit(1)
    if (!job) return null

    // Identity: one row per (org, email). The stored unique is on the raw
    // email (case-sensitive), so SQL matches case-insensitively and new
    // rows are lowercased up front. No FOR UPDATE lock: the plain INSERT
    // + the (job, candidate) unique + the 23505 -> 409 mapping handle the
    // double-submit race, mirroring createApplication.
    const [existingCandidate] = await tx
      .select()
      .from(candidateTable)
      .where(
        and(
          eq(candidateTable.organizationId, job.organizationId),
          sql`lower(${candidateTable.email}) = ${input.email}`
        )
      )
      .limit(1)

    // "This browser already proved it's this person": cookie token ->
    // sha256 -> an unexpired session row owned by the candidate. Sliding
    // window: every use re-anchors expiry at now + 90d.
    async function isTrustedBrowser(token: string | undefined, candidateId: string) {
      if (!token) return false
      const [session] = await tx
        .select({ id: candidateSessionTable.id })
        .from(candidateSessionTable)
        .where(
          and(
            eq(candidateSessionTable.candidateId, candidateId),
            eq(candidateSessionTable.tokenHash, hashToken(token)),
            gt(candidateSessionTable.expiresAt, new Date().toISOString())
          )
        )
        .limit(1)
      if (!session) return false
      await tx
        .update(candidateSessionTable)
        .set({
          lastUsedAt: new Date().toISOString(),
          expiresAt: new Date(
            Date.now() + CANDIDATE_SESSION_TTL_MS
          ).toISOString(),
        })
        .where(eq(candidateSessionTable.id, session.id))
      return true
    }

    // Minting-is-the-email rule — see public.service.ts: a confirm email
    // only goes out when a token is MINTED (raw tokens are never
    // stored, so re-sending always means re-minting).
    async function mintConfirmToken(applicationId: string) {
      // Invalidate any lingering confirm rows (stale-but-unclaimed) so
      // exactly one live confirm token exists per application at a time.
      await tx
        .update(applicationTokenTable)
        .set({ usedAt: new Date().toISOString() })
        .where(
          and(
            eq(applicationTokenTable.applicationId, applicationId),
            eq(applicationTokenTable.purpose, "confirm"),
            isNull(applicationTokenTable.usedAt)
          )
        )
      const confirmToken = generateToken()
      await tx.insert(applicationTokenTable).values({
        applicationId,
        tokenHash: hashToken(confirmToken),
        purpose: "confirm",
        expiresAt: new Date(Date.now() + CONFIRM_TOKEN_TTL_MS).toISOString(),
      })
      return confirmToken
    }

    // Fresh pair creation (candidate took from a bare row or brand-new) —
    // identical to the original flow, factored because both branches use it.
    async function createBornPendingOrTrusted(
      candidateId: string
    ): Promise<PublicApplyResult> {
      const trusted = await isTrustedBrowser(sessionCookieToken, candidateId)
      const status = trusted ? "confirmed" : "pending"

      const [application] = await tx
        .insert(applicationTable)
        .values({
          jobId: job.id,
          candidateId,
          // Snapshot: what THIS submission said. Never auto-synced from
          // candidate, so an admin renaming the candidate won't rewrite it.
          applicantName: input.name,
          applicantEmail: existingCandidate?.email ?? input.email,
          applicantPhone: input.phone,
          resume: input.resume ?? null,
          notes: input.notes ?? null,
          status: "applied",
          source: "application",
          confirmationStatus: status,
          confirmedAt: trusted ? new Date().toISOString() : null,
        })
        .returning()

      // A trusted browser skips the email step, so this application is born
      // `confirmed`. Apply the same profile-sync rule as confirmApplication:
      // the newest confirmed submission wins.
      if (trusted) {
        await tx
          .update(candidateTable)
          .set({
            hasConfirmedApplication: true,
            name: input.name,
            phone: input.phone,
          })
          .where(eq(candidateTable.id, candidateId))
      }

      const confirmToken = trusted ? undefined : await mintConfirmToken(application.id)

      return {
        outcome: "created",
        status,
        jobTitle: job.title,
        organizationName: job.organizationName,
        ...(confirmToken
          ? {
              confirmToken,
              applicationId: application.id,
              // A mint just happened → the full resend window starts now.
              resendCooldownSeconds: Math.ceil(
                CONFIRM_RESEND_COOLDOWN_MS / 1000
              ),
            }
          : {}),
      }
    }

    if (!existingCandidate) {
      const [created] = await tx
        .insert(candidateTable)
        .values({
          organizationId: job.organizationId,
          name: input.name,
          email: input.email,
          // candidate.phone is NOT NULL; the public form requires it.
          phone: input.phone,
          source: "application",
        })
        .returning()
      return await createBornPendingOrTrusted(created.id)
    }

    const candidate = existingCandidate

    // The pair row, if any, is locked so concurrent submits, an eventual
    // sweeper and an admin promote serialize instead of interleaving writes.
    const [pair] = await tx
      .select({
        id: applicationTable.id,
        applicantName: applicationTable.applicantName,
        applicantPhone: applicationTable.applicantPhone,
        resume: applicationTable.resume,
        notes: applicationTable.notes,
        status: applicationTable.status,
        confirmationStatus: applicationTable.confirmationStatus,
      })
      .from(applicationTable)
      .where(
        and(
          eq(applicationTable.jobId, job.id),
          eq(applicationTable.candidateId, candidate.id)
        )
      )
      .limit(1)
      .for("update")

    if (!pair) {
      // Candidate exists (bare admin lead, or applied elsewhere) but this
      // job is new to them — same as the fresh-creation path.
      return await createBornPendingOrTrusted(candidate.id)
    }

    const context = {
      jobTitle: job.title,
      organizationName: job.organizationName,
    }

    switch (pair.confirmationStatus) {
      case "confirmed":
        // No writes, no email — the candidate may resubmit freely here
        // without ever touching their verified application.
        return { outcome: "already_confirmed", status: "confirmed", ...context }

      case "declined":
        // Explicit opt-out stays locked; admin re-link is the unlock.
        return { outcome: "declined", status: "declined", ...context }

      case "expired": {
        // Window lapsed — restart, not rejection. The same row recycles
        // back to pending; the fresh submission becomes the snapshot.
        await tx
          .update(applicationTable)
          .set({
            applicantName: input.name,
            applicantPhone: input.phone,
            resume: input.resume ?? null,
            notes: input.notes ?? null,
            confirmationStatus: "pending",
            confirmedAt: null,
          })
          .where(eq(applicationTable.id, pair.id))
        const confirmToken = await mintConfirmToken(pair.id)
        return {
          outcome: "restarted",
          status: "pending",
          jobTitle: job.title,
          organizationName: job.organizationName,
          applicationId: pair.id,
          confirmToken,
          // An expired link is outside any cooldown window by
          // definition — this mint starts a fresh one.
          resendCooldownSeconds: Math.ceil(
            CONFIRM_RESEND_COOLDOWN_MS / 1000
          ),
        }
      }

      case "pending": {
        // A trusted session THIS candidate created is proof they own the
        // email — upgrade instead of emailing them again.
        if (await isTrustedBrowser(sessionCookieToken, candidate.id)) {
          const now = new Date().toISOString()
          await tx
            .update(applicationTable)
            .set({
              applicantName: input.name,
              applicantPhone: input.phone,
              resume: input.resume ?? null,
              notes: input.notes ?? null,
              confirmationStatus: "confirmed",
              confirmedAt: now,
            })
            .where(eq(applicationTable.id, pair.id))
          await tx
            .update(candidateTable)
            .set({ hasConfirmedApplication: true, name: input.name, phone: input.phone })
            .where(eq(candidateTable.id, candidate.id))
          return { outcome: "already_confirmed", status: "confirmed", ...context }
        }

        const snapshotChanged =
          input.name !== pair.applicantName ||
          input.phone !== pair.applicantPhone ||
          (input.resume ?? null) !== pair.resume ||
          (input.notes ?? null) !== pair.notes

        if (snapshotChanged) {
          // The pending row is THEIR draft — a resubmit that differs is
          // an update, not a duplicate. Admin fields (stage/status) stay.
          await tx
            .update(applicationTable)
            .set({
              applicantName: input.name,
              applicantPhone: input.phone,
              resume: input.resume ?? null,
              notes: input.notes ?? null,
            })
            .where(eq(applicationTable.id, pair.id))
        }

        // Cooldown gate (see the header comment): a surviving live token
        // IS the anchored "last DELIVERED email" — every mint the notify
        // layer failed to deliver gets discarded post-commit, so nothing
        // else can occupy this slot. Inside the window: snapshot updates
        // land (above), but NO mint/email — the emailed link is still
        // live and re-emailing is what the window exists to prevent.
        // Outside it (or nothing live — last send failed / link
        // expired): a fresh mint + email ships with this submit and the
        // window restarts on delivery.
        const [liveToken] = await tx
          .select({ createdAt: applicationTokenTable.createdAt })
          .from(applicationTokenTable)
          .where(
            and(
              eq(applicationTokenTable.applicationId, pair.id),
              eq(applicationTokenTable.purpose, "confirm"),
              isNull(applicationTokenTable.usedAt),
              gt(
                applicationTokenTable.expiresAt,
                new Date().toISOString()
              )
            )
          )
          .orderBy(desc(applicationTokenTable.createdAt))
          .limit(1)

        if (liveToken) {
          const elapsed =
            Date.now() - new Date(liveToken.createdAt).getTime()
          const cooldownRemaining =
            CONFIRM_RESEND_COOLDOWN_MS - elapsed
          if (cooldownRemaining > 0) {
            // In-window silent reuse: "your earlier link still works".
            // resendCooldownSeconds carries the server-truth remainder
            // so the panel's button restores its countdown even after a
            // page refresh.
            return {
              outcome: "pending_refreshed",
              status: "pending",
              snapshotChanged,
              jobTitle: job.title,
              organizationName: job.organizationName,
              resendCooldownSeconds: Math.ceil(cooldownRemaining / 1000),
            }
          }
          // Window over, link still usable — mintConfirmToken replaces
          // it so exactly one live row exists per pair (single-live-mint
          // invariant).
        }

        const confirmToken = await mintConfirmToken(pair.id)
        return {
          outcome: "pending_refreshed",
          status: "pending",
          snapshotChanged,
          jobTitle: job.title,
          organizationName: job.organizationName,
          applicationId: pair.id,
          confirmToken,
          resendCooldownSeconds: Math.ceil(
            CONFIRM_RESEND_COOLDOWN_MS / 1000
          ),
        }
      }
    }
  })
}

// ---------------------------------------------------------------
// POST /jobs/:slug/apply/resend — "didn't get the link?" Explicit,
// direct recovery for the pending/expired flow (no form, just the
// email). Raw tokens are never stored, so a resend ALWAYS means
// minting a new confirm token — and it emails on every call.
// ---------------------------------------------------------------
export type ResendConfirmResult =
  | {
      outcome: "resent"
      status: "pending"
      jobTitle: string
      organizationName: string
      applicantName: string
      // RAW token — a mint just happened; the route emails it and
      // discards the row (unclaimed-only) if delivery fails.
      confirmToken: string
      // Full window — this mint just (re)started it.
      resendCooldownSeconds: number
      // Internal, never serialized: identifies the mint to discard on a
      // failed send, so an undelivered raw link does not survive as a
      // dead claimable row.
      applicationId: string
    }
  | {
      // Locked: the last DELIVERED email's window is still running (its
      // link is live and reusable). retryAfterSeconds is the server-
      // truth remainder for the button countdown — no mint, no email.
      outcome: "cooldown"
      status: "pending"
      jobTitle: string
      organizationName: string
      retryAfterSeconds: number
    }
  | {
      outcome: "already_confirmed"
      status: "confirmed"
      jobTitle: string
      organizationName: string
    }
  | {
      outcome: "declined"
      status: "declined"
      jobTitle: string
      organizationName: string
    }
  // Neutral on purpose: this email has no pending application for the
  // job (or none at all). The reply must be indistinguishable from a
  // resend so probing /jobs/apply/resend cannot enumerate submissions.
  | { outcome: "noop"; status: "pending"; jobTitle: string; organizationName: string }

export async function resendConfirmApplication(
  slug: string,
  email: string
): Promise<ResendConfirmResult | null> {
  return db.transaction(async (tx) => {
    const [job] = await tx
      .select(jobPreviewColumns)
      .from(jobTable)
      .innerJoin(
        organizationTable,
        eq(jobTable.organizationId, organizationTable.id)
      )
      .where(activePublicJobFilter(slug))
      .limit(1)
    if (!job) return null

    const context = {
      jobTitle: job.title,
      organizationName: job.organizationName,
    }

    const [candidate] = await tx
      .select({ id: candidateTable.id })
      .from(candidateTable)
      .where(
        and(
          eq(candidateTable.organizationId, job.organizationId),
          sql`lower(${candidateTable.email}) = ${email}`
        )
      )
      .limit(1)
    if (!candidate) return { outcome: "noop", status: "pending", ...context }

    const [pair] = await tx
      .select({
        id: applicationTable.id,
        confirmationStatus: applicationTable.confirmationStatus,
        applicantName: applicationTable.applicantName,
      })
      .from(applicationTable)
      .where(
        and(
          eq(applicationTable.jobId, job.id),
          eq(applicationTable.candidateId, candidate.id)
        )
      )
      .limit(1)
      .for("update")
    if (!pair) return { outcome: "noop", status: "pending", ...context }

    switch (pair.confirmationStatus) {
      case "confirmed":
        return {
          outcome: "already_confirmed",
          status: "confirmed",
          ...context,
        }
      case "declined":
        return { outcome: "declined", status: "declined", ...context }

      case "pending":
      case "expired": {
        // Cooldown against the same ledger the submit path uses: a
        // surviving live confirm token = the last DELIVERED email.
        // Inside the window this endpoint stays locked and hands back
        // the server-truth remainder for the button countdown; past it
        // (or nothing live — failed last send / expired link) the
        // resend mints + emails a fresh link, restarting the window.
        const [liveToken] = await tx
          .select({ createdAt: applicationTokenTable.createdAt })
          .from(applicationTokenTable)
          .where(
            and(
              eq(applicationTokenTable.applicationId, pair.id),
              eq(applicationTokenTable.purpose, "confirm"),
              isNull(applicationTokenTable.usedAt),
              gt(
                applicationTokenTable.expiresAt,
                new Date().toISOString()
              )
            )
          )
          .orderBy(desc(applicationTokenTable.createdAt))
          .limit(1)
        if (
          liveToken &&
          Date.now() - new Date(liveToken.createdAt).getTime() <
            CONFIRM_RESEND_COOLDOWN_MS
        ) {
          const cooldownRemaining = Math.ceil(
            (CONFIRM_RESEND_COOLDOWN_MS -
              (Date.now() - new Date(liveToken.createdAt).getTime())) /
              1000
          )
          return {
            outcome: "cooldown",
            status: "pending",
            jobTitle: job.title,
            organizationName: job.organizationName,
            retryAfterSeconds: cooldownRemaining,
          }
        }

        // An expired row whose owner returns: recycle to pending (the
        // snapshot stands — resend carries no form data), then mint.
        if (pair.confirmationStatus === "expired") {
          await tx
            .update(applicationTable)
            .set({ confirmationStatus: "pending", confirmedAt: null })
            .where(eq(applicationTable.id, pair.id))
        }

        await tx
          .update(applicationTokenTable)
          .set({ usedAt: new Date().toISOString() })
          .where(
            and(
              eq(applicationTokenTable.applicationId, pair.id),
              eq(applicationTokenTable.purpose, "confirm"),
              isNull(applicationTokenTable.usedAt)
            )
          )
        const confirmToken = generateToken()
        await tx.insert(applicationTokenTable).values({
          applicationId: pair.id,
          tokenHash: hashToken(confirmToken),
          purpose: "confirm",
          expiresAt: new Date(Date.now() + CONFIRM_TOKEN_TTL_MS).toISOString(),
        })
        return {
          outcome: "resent",
          status: "pending",
          jobTitle: job.title,
          organizationName: job.organizationName,
          applicantName: pair.applicantName,
          applicationId: pair.id,
          confirmToken,
          resendCooldownSeconds: Math.ceil(
            CONFIRM_RESEND_COOLDOWN_MS / 1000
          ),
        }
      }
    }
  })
}

// ---------------------------------------------------------------
// POST /jobs/:slug/apply/status — read-only truth for the ?email=
// restored panel. No mint, no email, no recycle: it reports the pair's
// state and the CURRENT resend window (remaining seconds), so a page
// refresh re-renders the button already locked/counting instead of
// learning on the first click. Neutrality mirrors the resend endpoint:
// unknown (job, email) pairs answer `noop`, so probing cannot
// enumerate submissions — the confirmed/declined arms reveal the same
// states the apply/resend 409s already reveal.
// ---------------------------------------------------------------
export type PublicApplyStatusResult =
  | {
      outcome: "pending"
      status: "pending"
      jobTitle: string
      organizationName: string
      // A live (unclaimed + unexpired) confirm token exists — i.e. the
      // last delivered email's link still works. False = no live link
      // (last send failed, or the link expired): the panel's copy and
      // button both flip to "send it again".
      emailSent: boolean
      // Remaining resend window ONLY while it is actually running.
      resendCooldownSeconds?: number
    }
  | {
      outcome: "already_confirmed"
      status: "confirmed"
      jobTitle: string
      organizationName: string
    }
  | {
      outcome: "declined"
      status: "declined"
      jobTitle: string
      organizationName: string
    }
  | { outcome: "noop"; status: "pending"; jobTitle: string; organizationName: string }

export async function getPublicApplyStatus(
  slug: string,
  email: string
): Promise<PublicApplyStatusResult | null> {
  const [job] = await db
    .select(jobPreviewColumns)
    .from(jobTable)
    .innerJoin(
      organizationTable,
      eq(jobTable.organizationId, organizationTable.id)
    )
    .where(activePublicJobFilter(slug))
    .limit(1)
  if (!job) return null

  const context = {
    jobTitle: job.title,
    organizationName: job.organizationName,
  }

  const [candidate] = await db
    .select({ id: candidateTable.id })
    .from(candidateTable)
    .where(
      and(
        eq(candidateTable.organizationId, job.organizationId),
        sql`lower(${candidateTable.email}) = ${email}`
      )
    )
    .limit(1)
  if (!candidate) return { outcome: "noop", status: "pending", ...context }

  const [pair] = await db
    .select({
      id: applicationTable.id,
      confirmationStatus: applicationTable.confirmationStatus,
    })
    .from(applicationTable)
    .where(
      and(
        eq(applicationTable.jobId, job.id),
        eq(applicationTable.candidateId, candidate.id)
      )
    )
    .limit(1)
  if (!pair) return { outcome: "noop", status: "pending", ...context }

  if (pair.confirmationStatus === "confirmed") {
    return { outcome: "already_confirmed", status: "confirmed", ...context }
  }
  if (pair.confirmationStatus === "declined") {
    return { outcome: "declined", status: "declined", ...context }
  }

  // Pending or expired — is there a live (delivered + unclaimed +
  // unexpired) link, and how much of its resend window is left?
  const [liveToken] = await db
    .select({ createdAt: applicationTokenTable.createdAt })
    .from(applicationTokenTable)
    .where(
      and(
        eq(applicationTokenTable.applicationId, pair.id),
        eq(applicationTokenTable.purpose, "confirm"),
        isNull(applicationTokenTable.usedAt),
        gt(applicationTokenTable.expiresAt, new Date().toISOString())
      )
    )
    .orderBy(desc(applicationTokenTable.createdAt))
    .limit(1)
  if (!liveToken) {
    return { outcome: "pending", status: "pending", emailSent: false, ...context }
  }
  const elapsed = Date.now() - new Date(liveToken.createdAt).getTime()
  const cooldownRemaining = CONFIRM_RESEND_COOLDOWN_MS - elapsed
  return {
    outcome: "pending",
    status: "pending",
    emailSent: true,
    ...(cooldownRemaining > 0
      ? { resendCooldownSeconds: Math.ceil(cooldownRemaining / 1000) }
      : {}),
    ...context,
  }
}

// A token that was minted but whose confirm email FAILED to deliver is
// dead weight: the raw link exists only inside that failed email, so
// nobody can ever claim it. Deleting the row — single-use-guarded, only
// while still unclaimed — keeps the table to genuinely deliverable
// links and keeps a later resend's fresh mint unambiguous.
export async function discardUnclaimedConfirmToken(
  applicationId: string,
  rawToken: string
): Promise<void> {
  await db
    .delete(applicationTokenTable)
    .where(
      and(
        eq(applicationTokenTable.applicationId, applicationId),
        eq(applicationTokenTable.purpose, "confirm"),
        eq(applicationTokenTable.tokenHash, hashToken(rawToken)),
        isNull(applicationTokenTable.usedAt)
      )
    )
}

// ---------------------------------------------------------------
// POST /applications/confirm — flip `pending` to `confirmed` and mint
// the browser session.
// ---------------------------------------------------------------
export type ConfirmApplicationResult =
  | {
    state: "ok"
    sessionToken: string
    jobTitle: string
    organizationName: string
    applicantName: string
  }
  | { state: "used" | "expired" | "not_found" | "declined" }

export async function confirmApplication(
  token: string
): Promise<ConfirmApplicationResult> {
  // Minted before the lookup so ok-result assembly stays trivial; if the
  // token turns out invalid, the value is simply dropped (never stored).
  const sessionToken = generateToken()

  return db.transaction(async (tx) => {
    const [linkRow] = await tx
      .select({
        token: {
          id: applicationTokenTable.id,
          purpose: applicationTokenTable.purpose,
          expiresAt: applicationTokenTable.expiresAt,
          usedAt: applicationTokenTable.usedAt,
        },
        application: {
          id: applicationTable.id,
          confirmationStatus: applicationTable.confirmationStatus,
          applicantName: applicationTable.applicantName,
          applicantPhone: applicationTable.applicantPhone,
          createdAt: applicationTable.createdAt,
        },
        candidateId: candidateTable.id,
        jobTitle: jobTable.title,
        organizationName: organizationTable.name,
      })
      .from(applicationTokenTable)
      .innerJoin(
        applicationTable,
        eq(applicationTokenTable.applicationId, applicationTable.id)
      )
      .innerJoin(jobTable, eq(applicationTable.jobId, jobTable.id))
      .innerJoin(
        organizationTable,
        eq(jobTable.organizationId, organizationTable.id)
      )
      .innerJoin(
        candidateTable,
        eq(applicationTable.candidateId, candidateTable.id)
      )
      .where(eq(applicationTokenTable.tokenHash, hashToken(token)))
      .limit(1)

    // Purpose-scoped: a 'decline' token pasted into the confirm endpoint
    // (or vice versa) must not act — declining must never mint a session.
    if (!linkRow || linkRow.token.purpose !== "confirm") {
      return { state: "not_found" }
    }
    if (new Date(linkRow.token.expiresAt).getTime() <= Date.now()) {
      return { state: "expired" }
    }

    // Atomic single-use claim: `UPDATE ... WHERE used_at IS NULL` returns
    // the row only to the FIRST concurrent caller; a double-click race
    // collapses into `used` for everyone else without any extra locks.
    const usedAt = new Date().toISOString()
    const [claimed] = await tx
      .update(applicationTokenTable)
      .set({ usedAt })
      .where(
        and(
          eq(applicationTokenTable.id, linkRow.token.id),
          isNull(applicationTokenTable.usedAt)
        )
      )
      .returning()
    if (!claimed) return { state: "used" }

    if (linkRow.application.confirmationStatus === "declined") {
      return { state: "declined" }
    }
    if (linkRow.application.confirmationStatus === "expired") {
      // The row was flipped to `expired` (a future sweeper, or any manual
      // state fix — nothing could set it until then): an expired
      // application must NOT confirm silently AND must not issue a
      // session — recovery goes through a newly minted link (apply
      // restart / resend), never through this stale one.
      return { state: "expired" }
    }
    if (linkRow.application.confirmationStatus === "pending") {
      // Only ever moves pending -> confirmed: an already-confirmed
      // application is left untouched.
      await tx
        .update(applicationTable)
        .set({ confirmationStatus: "confirmed", confirmedAt: usedAt })
        .where(eq(applicationTable.id, linkRow.application.id))
    }

    // Lock the candidate row so concurrent confirms and admin edits
    // serialize instead of racing on the profile fields.
    await tx
      .select({ id: candidateTable.id })
      .from(candidateTable)
      .where(eq(candidateTable.id, linkRow.candidateId))
      .limit(1)
      .for("update")

    // Verifying the email is the latest, authoritative statement about this
    // candidate, so the submitted snapshot always wins over older edits.
    await tx
      .update(candidateTable)
      .set({
        hasConfirmedApplication: true,
        name: linkRow.application.applicantName,
        phone: linkRow.application.applicantPhone,
      })
      .where(eq(candidateTable.id, linkRow.candidateId))

    await tx.insert(candidateSessionTable).values({
      candidateId: linkRow.candidateId,
      tokenHash: hashToken(sessionToken),
      expiresAt: new Date(Date.now() + CANDIDATE_SESSION_TTL_MS).toISOString(),
    })

    return {
      state: "ok",
      sessionToken,
      jobTitle: linkRow.jobTitle,
      organizationName: linkRow.organizationName,
      applicantName: linkRow.application.applicantName,
    }
  })
}

// The canonical public representation of one application. Returned by the
// session-authenticated GET and partially by the PATCH below.
export type ViewedApplication = {
  id: string
  status: (typeof applicationTable.status.enumValues)[number]
  // When the application was created (candidate-visible "applied on").
  appliedAt: string
  name: string
  phone: string
  resume: string | null
  notes: string | null
  jobTitle: string
  organizationName: string
}

// ---------------------------------------------------------------
// POST /candidate-sessions — exchange the "View / edit application"
// token from the admin-link email for a candidate session. One call on
// purpose (OAuth token-endpoint pattern): the emailed token is the
// credential, so verifying it is not a preceding step — it is the access
// check that gates the only write here. Resolve + the session write
// share one transaction so a session is never minted against a
// token/candidate row that vanished mid-flight (deleting an application
// cascades its tokens). NOT single-use: the emailed token stays valid
// for its whole TTL so the candidate can return after clearing cookies
// (an admin cannot re-send — re-linking the same pair is a 409). Rows
// track DEVICES, never visits: a browser whose cookie is still valid
// slides its own row in place (expiry re-anchored at now + 90d, same
// raw token) so it can reload the link all day without growing the
// table, while a cookieless browser (another device, cleared cookies,
// a cookie-void preview) mints its OWN fresh row and keeps its OWN
// cookie — N devices hold N simultaneously-valid sessions and none
// ever kicks another. The page then reads/edits the ONE application
// the session's candidate owns via GET/PATCH
// /applications/:applicationId. Honors the resolver's usedAt check:
// rotation (application.notify.ts) and a decline claim instantly kill
// the view generation, so every exchange only ever accepts the one
// live link.
// ---------------------------------------------------------------
export type CreateCandidateSessionResult =
  | { state: "ok"; sessionToken: string; applicationId: string }
  | { state: "expired" | "not_found" }

export async function createCandidateSession(
  token: string,
  // The hf_candidate_session raw token when the browser brought one:
  // still valid for the resolved candidate -> THAT row slides in place
  // (same cookie identity) instead of anything being re-signed.
  sessionCookieToken?: string
): Promise<CreateCandidateSessionResult> {
  // Fresh raw credential for the mint path below; minted before the
  // lookup so ok-result assembly stays trivial (dropped, never stored,
  // when the token turns out invalid).
  const sessionToken = generateToken()

  return db.transaction(async (tx) => {
    // Step 1 — resolve the credential. The emailed token maps to the one
    // (application, candidate) pair it was minted for; anything else is
    // not_found. Read-only up to and including expiry.
    async function resolveViewToken(): Promise<
      | { state: "ok"; applicationId: string; candidateId: string }
      | { state: "not_found" | "expired" }
    > {
      const [linkRow] = await tx
        .select({
          applicationId: applicationTokenTable.applicationId,
          purpose: applicationTokenTable.purpose,
          expiresAt: applicationTokenTable.expiresAt,
          candidateId: applicationTable.candidateId,
        })
        .from(applicationTokenTable)
        .innerJoin(
          applicationTable,
          eq(applicationTokenTable.applicationId, applicationTable.id)
        )
        .where(
          and(
            eq(applicationTokenTable.tokenHash, hashToken(token)),
            // usedAt set = rotated away (newer email) or superseded by a
            // decline claim: dead like anything that doesn't resolve —
            // no oracle between "never existed" and "was replaced".
            isNull(applicationTokenTable.usedAt)
          )
        )
        .limit(1)

      if (!linkRow || linkRow.purpose !== "view") {
        return { state: "not_found" }
      }
      if (new Date(linkRow.expiresAt).getTime() <= Date.now()) {
        return { state: "expired" }
      }
      return {
        state: "ok",
        applicationId: linkRow.applicationId,
        candidateId: linkRow.candidateId,
      }
    }

    // Step 2 — slide or mint the session; returns the raw token the
    // response cookie must carry. The only writes; the caller checks the
    // resolved credential so this can never run for an invalid token.
    async function slideOrMintCandidateSession(
      candidateId: string
    ): Promise<string> {
      const now = new Date().toISOString()
      const freshExpiresAt = new Date(
        Date.now() + CANDIDATE_SESSION_TTL_MS
      ).toISOString()

      // (a) The cookie this browser brought is still valid for the
      // resolved candidate — no new row, no new credential: the row just
      // slides (expiry re-anchored + lastUsed stamped) and the same raw
      // token comes back so the Set-Cookie maxAge restarts too.
      if (sessionCookieToken) {
        const [presented] = await tx
          .select({ id: candidateSessionTable.id })
          .from(candidateSessionTable)
          .where(
            and(
              eq(candidateSessionTable.candidateId, candidateId),
              eq(
                candidateSessionTable.tokenHash,
                hashToken(sessionCookieToken)
              ),
              gt(candidateSessionTable.expiresAt, now)
            )
          )
          .limit(1)
        if (presented) {
          await tx
            .update(candidateSessionTable)
            .set({ lastUsedAt: now, expiresAt: freshExpiresAt })
            .where(eq(candidateSessionTable.id, presented.id))
          return sessionCookieToken
        }
      }

      // (b) No live session matches what the browser presented — another
      // device, or cookies cleared. Mint a fresh row for THIS browser and
      // hand it its own raw token: the standard "sign in on a new device"
      // of every session store. Rows belong to devices, not to the
      // candidate as a whole, so devices hold INDEPENDENT cookies that
      // stay valid at the same time — a newer device can never kick an
      // older one by overwriting its credential (a raw token can only be
      // delivered to the browser that will carry it). The table still
      // can't grow per visit: the same browser always lands on (a).
      await tx.insert(candidateSessionTable).values({
        candidateId,
        tokenHash: hashToken(sessionToken),
        expiresAt: freshExpiresAt,
      })
      return sessionToken
    }

    const credentials = await resolveViewToken()
    if (credentials.state !== "ok") {
      return { state: credentials.state }
    }

    const cookieToken = await slideOrMintCandidateSession(
      credentials.candidateId
    )

    return {
      state: "ok",
      sessionToken: cookieToken,
      applicationId: credentials.applicationId,
    }
  })
}

// ---------------------------------------------------------------
// GET /applications/:applicationId — safe, session-authenticated read.
// No writes and no Set-Cookie: the session was created by
// POST /candidate-sessions. Scope check mirrors the PATCH below so a
// cookie can never read another candidate's application (404, not 403,
// to avoid an existence leak).
// ---------------------------------------------------------------
export type GetOwnApplicationResult =
  | { state: "ok"; application: ViewedApplication }
  | { state: "session_invalid" }
  | { state: "forbidden" }
  // The candidate withdrew via their emailed decline link: their live
  // session no longer reaches the (now org-hidden) application.
  | { state: "declined" }

export async function getOwnApplication(
  sessionCookieToken: string,
  applicationId: string
): Promise<GetOwnApplicationResult> {
  const [session] = await db
    .select({ candidateId: candidateSessionTable.candidateId })
    .from(candidateSessionTable)
    .where(
      and(
        eq(candidateSessionTable.tokenHash, hashToken(sessionCookieToken)),
        gt(candidateSessionTable.expiresAt, new Date().toISOString())
      )
    )
    .limit(1)
  if (!session) return { state: "session_invalid" }

  const [application] = await db
    .select({
      id: applicationTable.id,
      status: applicationTable.status,
      confirmationStatus: applicationTable.confirmationStatus,
      createdAt: applicationTable.createdAt,
      applicantName: applicationTable.applicantName,
      applicantPhone: applicationTable.applicantPhone,
      resume: applicationTable.resume,
      notes: applicationTable.notes,
      jobTitle: jobTable.title,
      organizationName: organizationTable.name,
    })
    .from(applicationTable)
    .innerJoin(jobTable, eq(applicationTable.jobId, jobTable.id))
    .innerJoin(
      organizationTable,
      eq(jobTable.organizationId, organizationTable.id)
    )
    .where(
      and(
        eq(applicationTable.id, applicationId),
        eq(applicationTable.candidateId, session.candidateId)
      )
    )
    .limit(1)
  if (!application) return { state: "forbidden" }

  // Withdrawn ("I didn't apply"): the candidate keeps the session, but
  // the application left the org's pipeline and its emailed access died
  // with the decline claim — a leftover session may not read it either.
  if (application.confirmationStatus === "declined") {
    return { state: "declined" }
  }

  return {
    state: "ok",
    application: {
      id: application.id,
      status: application.status,
      appliedAt: new Date(application.createdAt).toISOString(),
      name: application.applicantName,
      phone: application.applicantPhone,
      resume: application.resume,
      notes: application.notes,
      jobTitle: application.jobTitle,
      organizationName: application.organizationName,
    },
  }
}

// ---------------------------------------------------------------
// PATCH /applications/:applicationId — session-authed edits from the
// view/edit page. Scope check: the application must belong to the
// session's candidate, so a cookie can never touch another candidate's
// row. Editing name/phone syncs the base candidate profile too — the
// inbox owner is the authoritative last editor (their words win over
// admin-entered data; a LATER admin edit still wins because it happens
// after). Pipeline stage is admin-owned and not editable here.
// ---------------------------------------------------------------
export type UpdateOwnApplicationResult =
  | { state: "ok"; application: Omit<ViewedApplication, "jobTitle" | "organizationName"> }
  | { state: "session_invalid" }
  | { state: "forbidden" }
  // Withdrawn via the emailed decline link: edits are refused even for
  // a leftover live session — a declined row is frozen, otherwise quiet
  // edits would resurface if an admin re-linked the candidate later.
  | { state: "declined" }

export async function updateOwnApplication(
  sessionCookieToken: string,
  applicationId: string,
  input: CandidateApplicationUpdateInput
): Promise<UpdateOwnApplicationResult> {
  return db.transaction(async (tx) => {
    const [session] = await tx
      .select({
        id: candidateSessionTable.id,
        candidateId: candidateSessionTable.candidateId,
      })
      .from(candidateSessionTable)
      .where(
        and(
          eq(candidateSessionTable.tokenHash, hashToken(sessionCookieToken)),
          gt(candidateSessionTable.expiresAt, new Date().toISOString())
        )
      )
      .limit(1)
    if (!session) return { state: "session_invalid" }

    const [application] = await tx
      .select()
      .from(applicationTable)
      .where(
        and(
          eq(applicationTable.id, applicationId),
          eq(applicationTable.candidateId, session.candidateId)
        )
      )
      .limit(1)
      .for("update")
    if (!application) return { state: "forbidden" }

    // Withdrawn ("I didn't apply"): frozen. A declined row is hidden
    // from the org and its emailed access died with the decline claim;
    // a leftover live session must not edit it either.
    if (application.confirmationStatus === "declined") {
      return { state: "declined" }
    }

    const [updated] = await tx
      .update(applicationTable)
      .set({
        ...(input.name !== undefined && { applicantName: input.name }),
        ...(input.phone !== undefined && { applicantPhone: input.phone }),
        ...(input.resume !== undefined && { resume: input.resume }),
        ...(input.notes !== undefined && { notes: input.notes }),
      })
      .where(eq(applicationTable.id, applicationId))
      .returning()

    // Identity edits propagate to the base profile (guarded by the row
    // lock so a concurrent admin edit or confirm serializes).
    if (input.name !== undefined || input.phone !== undefined) {
      await tx
        .select({ id: candidateTable.id })
        .from(candidateTable)
        .where(eq(candidateTable.id, session.candidateId))
        .limit(1)
        .for("update")

      await tx
        .update(candidateTable)
        .set({
          ...(input.name !== undefined && { name: input.name }),
          ...(input.phone !== undefined && { phone: input.phone }),
        })
        .where(eq(candidateTable.id, session.candidateId))
    }

    return {
      state: "ok",
      application: {
        id: updated.id,
        status: updated.status,
        appliedAt: new Date(updated.createdAt).toISOString(),
        name: updated.applicantName,
        phone: updated.applicantPhone,
        resume: updated.resume,
        notes: updated.notes,
      },
    }
  })
}

// ---------------------------------------------------------------
// POST /applications/decline — the "I didn't apply" escape hatch for
// admin-linked applications. A single-use 'decline' token (7d, minted
// by application.notify.ts when the link email goes out) flips a
// `confirmed` application to `declined`. Org views list only
// non-declined rows, so the application leaves the pipeline. Deliberately
// session-free: declining is anonymous and must not log the clicker in.
// ---------------------------------------------------------------
export type DeclineApplicationResult =
  | {
    state: "ok"
    jobTitle: string
    organizationName: string
    applicantName: string
  }
  | { state: "used" | "expired" | "not_found" }

export async function declineApplication(
  token: string
): Promise<DeclineApplicationResult> {
  return db.transaction(async (tx) => {
    const [linkRow] = await tx
      .select({
        token: {
          id: applicationTokenTable.id,
          purpose: applicationTokenTable.purpose,
          expiresAt: applicationTokenTable.expiresAt,
          usedAt: applicationTokenTable.usedAt,
        },
        application: {
          id: applicationTable.id,
          confirmationStatus: applicationTable.confirmationStatus,
          applicantName: applicationTable.applicantName,
        },
        candidate: {
          id: candidateTable.id,
          hasConfirmedApplication: candidateTable.hasConfirmedApplication,
        },
        jobTitle: jobTable.title,
        organizationName: organizationTable.name,
      })
      .from(applicationTokenTable)
      .innerJoin(
        applicationTable,
        eq(applicationTokenTable.applicationId, applicationTable.id)
      )
      .innerJoin(jobTable, eq(applicationTable.jobId, jobTable.id))
      .innerJoin(
        organizationTable,
        eq(jobTable.organizationId, organizationTable.id)
      )
      .innerJoin(
        candidateTable,
        eq(applicationTable.candidateId, candidateTable.id)
      )
      .where(eq(applicationTokenTable.tokenHash, hashToken(token)))
      .limit(1)

    if (!linkRow || linkRow.token.purpose !== "decline") {
      return { state: "not_found" }
    }
    if (new Date(linkRow.token.expiresAt).getTime() <= Date.now()) {
      return { state: "expired" }
    }

    // Atomic single-use claim: the same double-click collapse as
    // confirmApplication — first caller proceeds, everyone else sees `used`.
    const usedAt = new Date().toISOString()
    const [claimed] = await tx
      .update(applicationTokenTable)
      .set({ usedAt })
      .where(
        and(
          eq(applicationTokenTable.id, linkRow.token.id),
          isNull(applicationTokenTable.usedAt)
        )
      )
      .returning()
    if (!claimed) return { state: "used" }

    // Withdrawal ends all emailed access for the pair: the sibling VIEW
    // link dies with the decline claim (the rotation invariant guarantees
    // at most one live view link exists). Both layers covered — this
    // usedAt kills the token at the exchange resolver's usedAt check, and
    // the declined gate refuses the candidate's leftover live session on
    // GET/PATCH.
    await tx
      .update(applicationTokenTable)
      .set({ usedAt })
      .where(
        and(
          eq(applicationTokenTable.applicationId, linkRow.application.id),
          eq(applicationTokenTable.purpose, "view"),
          isNull(applicationTokenTable.usedAt)
        )
      )

    // Only ever moves `confirmed` -> `declined`; any other state is left
    // untouched (a deleted application cascades its token away, so `ok`
    // here always had a live row).
    if (linkRow.application.confirmationStatus === "confirmed") {
      await tx
        .update(applicationTable)
        .set({ confirmationStatus: "declined" })
        .where(eq(applicationTable.id, linkRow.application.id))

      // Recompute the Verified badge while holding the candidate row:
      // "Verified" means the candidate still has at least one CONFIRMED
      // application — a declined (or pending) one must not keep it lit.
      // Same confirmed-only rule as deleteApplication.
      const [candidateRow] = await tx
        .select()
        .from(candidateTable)
        .where(eq(candidateTable.id, linkRow.candidate.id))
        .limit(1)
        .for("update")

      if (candidateRow) {
        const [remaining] = await tx
          .select({ id: applicationTable.id })
          .from(applicationTable)
          .where(
            and(
              eq(applicationTable.candidateId, candidateRow.id),
              eq(applicationTable.confirmationStatus, "confirmed")
            )
          )
          .limit(1)

        if (!remaining && candidateRow.hasConfirmedApplication) {
          await tx
            .update(candidateTable)
            .set({ hasConfirmedApplication: false })
            .where(eq(candidateTable.id, candidateRow.id))
        }
      }
    }

    return {
      state: "ok",
      jobTitle: linkRow.jobTitle,
      organizationName: linkRow.organizationName,
      applicantName: linkRow.application.applicantName,
    }
  })
}
