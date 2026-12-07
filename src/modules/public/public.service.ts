import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm"
import { db } from "../../db/index.js"
import {
  applicationTable,
  applicationTokenTable,
  assetTable,
  candidateSessionTable,
  candidateTable,
  jobTable,
  organizationTable,
} from "../../db/schema.js"
import { generateToken, hashToken } from "../../lib/token.js"
import {
  destroyAsset,
  isResumeKeyForOrganization,
} from "../upload/cloudinary.js"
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
// CONFIRM-EMAIL RATE LIMIT — how often a confirm email may go out for
// ONE application.
//
// The old rule was "one email per hour, then say nothing": a candidate
// who lost the link had no recovery for up to an hour, and a repeat
// submit was swallowed with no mail and no explanation. The ledger is a
// FLOOR plus a CAP now:
//
//   * FLOOR (CONFIRM_RESEND_FLOOR_MS): two confirm emails for the same
//     application cannot be closer than this. Inside the floor the live
//     link is reused silently — that is the double-click / double-submit
//     guard, NOT a swallow.
//   * CAP (CONFIRM_RESEND_MAX_PER_24H): at most this many confirm
//     emails per application per rolling 24h. This is the anti-email-
//     bomb bound on the UNAUTHENTICATED endpoints (anyone may POST a
//     victim's address to /apply/resend), and it is STRICTER than the
//     old one-per-hour rule, which allowed 24 in a rolling day.
//
// The ledger IS the application_token table: a confirm row that SURVIVES
// the post-commit notify step is a DELIVERED email (the notify layer
// deletes the rows whose send failed), so counting the rows minted in
// the last 24h counts the emails that actually went out.
//
// Enforcement is 100% server-side; clients only ever render numbers the
// server hands them. Tune the limits by editing these two constants.
// ---------------------------------------------------------------
const CONFIRM_RESEND_FLOOR_MS = 60 * 1000
const CONFIRM_RESEND_MAX_PER_24H = 10
const CONFIRM_RESEND_WINDOW_MS = 24 * 60 * 60 * 1000
const CONFIRM_TOKEN_TTL_MS = 24 * 60 * 60 * 1000
const CANDIDATE_SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000

export const CANDIDATE_SESSION_TTL_SECONDS = Math.floor(
  CANDIDATE_SESSION_TTL_MS / 1000
)

// The rate-limit ledger and the mint both run inside a transaction, so
// they take the tx — never the pool-level `db`, which would read outside
// the transaction's snapshot. The status endpoint is read-only and runs
// on `db` itself.
type LedgerExecutor = Tx | typeof db

// The rate-limit ledger for ONE application's confirm emails.
export type ConfirmEmailLedger = {
  // Confirm emails that actually went out in the last 24h.
  sentInWindow: number
  // When the newest of them went out (null = never).
  lastSentAt: string | null
  // Ms until the next email may go out (0 = right now).
  floorRemainingMs: number
  // The rolling-day cap is spent.
  capReached: boolean
  // Seconds until the cap frees a slot — the OLDEST row leaves the
  // rolling window first.
  capRetryAfterSeconds: number
}

// Counts the confirm emails this application has actually received and
// answers the two questions the rate limit asks: is the floor still
// running (too soon for another email), and is the rolling-day cap
// spent (too many emails already).
async function confirmEmailLedger(
  executor: LedgerExecutor,
  applicationId: string
): Promise<ConfirmEmailLedger> {
  const now = Date.now()
  const windowStart = new Date(now - CONFIRM_RESEND_WINDOW_MS).toISOString()
  const rows = await executor
    .select({ createdAt: applicationTokenTable.createdAt })
    .from(applicationTokenTable)
    .where(
      and(
        eq(applicationTokenTable.applicationId, applicationId),
        eq(applicationTokenTable.purpose, "confirm"),
        gt(applicationTokenTable.createdAt, windowStart)
      )
    )
    .orderBy(desc(applicationTokenTable.createdAt))

  const sentInWindow = rows.length
  const lastSentAt = rows[0]?.createdAt ?? null
  const floorRemainingMs = lastSentAt
    ? Math.max(
        0,
        CONFIRM_RESEND_FLOOR_MS - (now - new Date(lastSentAt).getTime())
      )
    : 0
  const capReached = sentInWindow >= CONFIRM_RESEND_MAX_PER_24H
  const oldest = rows[rows.length - 1]
  const capRetryAfterSeconds =
    capReached && oldest
      ? Math.max(
          1,
          Math.ceil(
            (new Date(oldest.createdAt).getTime() +
              CONFIRM_RESEND_WINDOW_MS -
              now) /
              1000
          )
        )
      : 0

  return {
    sentInWindow,
    lastSentAt,
    floorRemainingMs,
    capReached,
    capRetryAfterSeconds,
  }
}

// Mint a fresh confirm token for one application. The RAW token exists
// only in the caller's hand (it is emailed and never stored); the DB
// keeps its sha256.
//
// Every live confirm row is retired first, so exactly ONE live confirm
// link exists per application — the same "newest email wins" rule the
// view/decline links follow. Re-minting therefore retires the previous
// link: raw tokens are never stored, so a re-send can only ever carry a
// NEW link, never the old one.
async function mintConfirmToken(
  executor: Tx,
  applicationId: string
): Promise<string> {
  await executor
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
  await executor.insert(applicationTokenTable).values({
    applicationId,
    tokenHash: hashToken(confirmToken),
    purpose: "confirm",
    expiresAt: new Date(Date.now() + CONFIRM_TOKEN_TTL_MS).toISOString(),
  })
  return confirmToken
}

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

// Upload-signature scope for the public apply form. Anyone may apply to an
// ACTIVE job, so this signature cannot be candidate-scoped — the job (and
// therefore the org folder) is the only boundary available. The key is
// re-checked against that folder when the application is written.
export async function getPublicApplyOrganizationId(
  slug: string
): Promise<string | null> {
  const [job] = await db
    .select({ organizationId: jobTable.organizationId })
    .from(jobTable)
    .where(activePublicJobFilter(slug))
    .limit(1)
  return job?.organizationId ?? null
}

// ---------------------------------------------------------------
// POST /jobs/:slug/apply — one row per (job, candidate), trusted
// browsers skip the email step. The DUPLICATE pair is a first-class
// outcome instead of an error (the only remaining 409 is the rare
// first-apply race caught by the route):
//
//   no pair            -> create (pending + confirm email | trusted-confirmed)
//   pending            -> "continue": snapshot updated in place when the
//                         resubmit differs; a confirm email goes out with
//                         every resubmit that is not inside the rate
//                         limit's floor (the old "live link is reused for
//                         an hour" rule swallowed the repeat). A trusted
//                         session on a pending pair upgrades it to
//                         confirmed with no email at all.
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
      // TRUE when THIS browser holds a candidate session that owns the
      // application — i.e. it already proved the email address. Only then
      // may the client offer "view / edit" and "cancel" for it: without
      // a session those routes answer 401, and minting a session here
      // would hand a stranger every application of that email address.
      canManage: boolean
    }
  | {
      outcome: "pending_refreshed"
      status: "pending"
      snapshotChanged: boolean
      jobTitle: string
      organizationName: string
      // Present ONLY when a mint happened (the rate limit allowed it) —
      // then the confirm email goes out with this submit and the pair's
      // previous link is invalidated. Absent when the link that went out
      // a moment ago is reused (inside the floor) or when the daily cap
      // is spent.
      confirmToken?: string
      // Full window after a mint, remaining on the silent reuse inside
      // the floor. Absent when the daily cap is spent.
      resendCooldownSeconds?: number
      // The rolling-day cap is spent: no email can go out until a slot
      // frees up. The panel says so instead of showing a countdown that
      // would never end.
      resendLimitReached?: boolean
      // Seconds until the cap frees a slot (server truth).
      resendRetryAfterSeconds?: number
      // Internal, never serialized — see the created arm.
      applicationId?: string
      // See the created arm.
      canManage: boolean
    }
  | {
      outcome: "restarted"
      status: "pending"
      jobTitle: string
      organizationName: string
      confirmToken: string
      // Full window — a restart always mints + emails (an expired link
      // is by definition outside the rate limit's floor).
      resendCooldownSeconds?: number
      // Internal, never serialized — see the created arm.
      applicationId?: string
      // See the created arm.
      canManage: boolean
    }
  | {
      outcome: "already_confirmed"
      status: "confirmed"
      jobTitle: string
      organizationName: string
      // Which application the pair points at — lets the panel link into
      // the session-authed review page when canManage says this browser
      // may.
      applicationId: string
      // See the created arm.
      canManage: boolean
    }
  // An existing pair (pending / declined / expired) just transitioned to
  // confirmed because THIS browser holds a trusted session. Distinct from
  // `already_confirmed`: something actually changed here, so the client
  // owes a plain receipt + view/edit links, not "nothing new was sent."
  | {
      outcome: "confirmed_instantly"
      status: "confirmed"
      jobTitle: string
      organizationName: string
      applicationId: string
      canManage: boolean
    }
  | {
      outcome: "declined"
      status: "declined"
      jobTitle: string
      organizationName: string
    }
  // The submitted resumeKey is not inside the job's org folder. Rejected
  // before any write; the route answers 400.
  | { outcome: "invalid_resume" }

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

    // Fresh uploads are signed for this job's org; anything else is another
    // org's asset and must never be attached by guessing a public_id.
    if (
      input.resumeKey &&
      !isResumeKeyForOrganization(input.resumeKey, job.organizationId)
    ) {
      return { outcome: "invalid_resume" }
    }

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

    // Sync the candidate row's name/phone from this submission when the
    // lead is an unverified public-apply candidate. The application row
    // already carries `applicantName` as a snapshot; this keeps the
    // candidate table's name in step so it isn't stuck on a stale value.
    //
    // Scoped to `source === "application"` leads with no confirmed
    // application: admin-created leads keep their manually-set name, and
    // once confirmed, confirmApplication owns the profile sync.
    async function syncUnverifiedApplicationLead(
      candidate: typeof candidateTable.$inferSelect,
      input: PublicApplyInput
    ) {
      if (
        candidate.source === "application" &&
        !candidate.hasConfirmedApplication
      ) {
        await tx
          .update(candidateTable)
          .set({ name: input.name, phone: input.phone })
          .where(eq(candidateTable.id, candidate.id))
      }
    }

    // Minting-is-the-email rule — see the module-level mintConfirmToken:
    // a confirm email only goes out when a token is MINTED (raw tokens
    // are never stored, so re-sending always means re-minting).

    // Fresh pair creation (candidate took from a bare row or brand-new) —
    // identical to the original flow, factored because both branches use it.
    async function createBornPendingOrTrusted(
      candidate: typeof candidateTable.$inferSelect
    ): Promise<PublicApplyResult> {
      const trusted = await isTrustedBrowser(sessionCookieToken, candidate.id)
      const status = trusted ? "confirmed" : "pending"

      // A submitted resume creates an asset row; the application references it.
      const newAssetId = input.resumeKey
        ? (
            await tx
              .insert(assetTable)
              .values({
                assetKey: input.resumeKey,
                assetFilename: input.resumeFileName ?? null,
                resourceType: "raw",
                deliveryType: "authenticated",
              })
              .returning()
          )[0]?.id ?? null
        : null

      const [application] = await tx
        .insert(applicationTable)
        .values({
          jobId: job.id,
          candidateId: candidate.id,
          // Snapshot: what THIS submission said. Never auto-synced from
          // candidate, so an admin renaming the candidate won't rewrite it.
          applicantName: input.name,
          // The email THIS submission carried — NOT the candidate row's
          // stored casing. The identity lookup is case-insensitive, so a
          // pre-existing row may hold "Jane.Doe@Acme.com" while the
          // candidate typed "jane.doe@acme.com"; the snapshot is what
          // the candidate said, so it is what the application carries.
          applicantEmail: input.email,
          applicantPhone: input.phone,
          notes: input.notes ?? null,
          resumeKey: input.resumeKey ?? null,
          resumeFileName: input.resumeKey
            ? (input.resumeFileName ?? null)
            : null,
          assetId: newAssetId,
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
          .where(eq(candidateTable.id, candidate.id))
      }

      // Keep an unverified application-sourced candidate row in step with
      // the latest submission — not just the application snapshot. Admin-
      // sourced leads and already-confirmed candidates are left alone.
      if (
        !trusted &&
        candidate.source === "application" &&
        !candidate.hasConfirmedApplication
      ) {
        await syncUnverifiedApplicationLead(candidate, input)
      }

      const confirmToken = trusted
        ? undefined
        : await mintConfirmToken(tx, application.id)

      return {
        outcome: "created",
        status,
        jobTitle: job.title,
        organizationName: job.organizationName,
        // Internal, never serialized (the route builds its response from
        // explicit fields). Always attached — not only when a confirm
        // token exists — so the trusted-browser RECEIPT can mint the
        // view/cancel links too; that path has no other email.
        applicationId: application.id,
        // The trusted path IS the session path: this browser already
        // proved the email, so it may view / edit / cancel the row.
        canManage: trusted,
        ...(confirmToken
          ? {
              confirmToken,
              // A mint just happened → the floor starts now.
              resendCooldownSeconds: Math.ceil(
                CONFIRM_RESEND_FLOOR_MS / 1000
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
      return await createBornPendingOrTrusted(created)
    }

    const candidate = existingCandidate

    // The pair row, if any, is locked so concurrent submits, an eventual
    // sweeper and an admin promote serialize instead of interleaving writes.
    const [pair] = await tx
      .select({
        id: applicationTable.id,
        applicantName: applicationTable.applicantName,
        applicantPhone: applicationTable.applicantPhone,
        notes: applicationTable.notes,
        resumeKey: applicationTable.resumeKey,
        resumeFileName: applicationTable.resumeFileName,
        assetId: applicationTable.assetId,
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
      return await createBornPendingOrTrusted(candidate)
    }

    const context = {
      jobTitle: job.title,
      organizationName: job.organizationName,
    }

    switch (pair.confirmationStatus) {
      case "confirmed":
        // No writes, no email — the candidate may resubmit freely here
        // without ever touching their verified application.
        return {
          outcome: "already_confirmed",
          status: "confirmed",
          ...context,
          applicationId: pair.id,
          canManage: await isTrustedBrowser(sessionCookieToken, candidate.id),
        }

      case "declined": {
        // A declined row is revivable through the public apply flow:
        //   - no session: recycle to pending, re-snapshot, re-mint + re-email (P8)
        //   - trusted session: revive straight to confirmed, no email (P9)
        const trusted = await isTrustedBrowser(sessionCookieToken, candidate.id)

        if (trusted) {
          const now = new Date().toISOString()
          await tx
            .update(applicationTable)
            .set({
              applicantName: input.name,
              applicantPhone: input.phone,
              notes: input.notes ?? null,
              // A resubmit that brings no file keeps the resume already on
              // the row — the form is blank on a repeat apply, and losing
              // the file to an omission would be silent data loss.
              resumeKey: input.resumeKey ?? pair.resumeKey,
              resumeFileName: input.resumeKey
                ? (input.resumeFileName ?? null)
                : pair.resumeFileName,
              assetId: input.resumeKey
                ? (await tx
                    .insert(assetTable)
                    .values({
                      assetKey: input.resumeKey,
                      assetFilename: input.resumeFileName ?? null,
                      resourceType: "raw",
                      deliveryType: "authenticated",
                    })
                    .returning())[0]?.id ?? pair.assetId
                : pair.assetId,
              confirmationStatus: "confirmed",
              confirmedAt: now,
            })
            .where(eq(applicationTable.id, pair.id))
          await tx
            .update(candidateTable)
            .set({ hasConfirmedApplication: true, name: input.name, phone: input.phone })
            .where(eq(candidateTable.id, candidate.id))
          return {
            outcome: "confirmed_instantly",
            status: "confirmed",
            ...context,
            applicationId: pair.id,
            canManage: true,
          }
        }

        // Recycle to pending and apply the same snapshot + profile-sync
        // treatment as the pending arm.
        await tx
          .update(applicationTable)
          .set({
            applicantName: input.name,
            applicantPhone: input.phone,
            notes: input.notes ?? null,
            resumeKey: input.resumeKey ?? pair.resumeKey,
            resumeFileName: input.resumeKey
              ? (input.resumeFileName ?? null)
              : pair.resumeFileName,
            assetId: input.resumeKey
              ? (await tx
                  .insert(assetTable)
                  .values({
                    assetKey: input.resumeKey,
                    assetFilename: input.resumeFileName ?? null,
                    resourceType: "raw",
                    deliveryType: "authenticated",
                  })
                  .returning())[0]?.id ?? pair.assetId
              : pair.assetId,
            confirmationStatus: "pending",
            confirmedAt: null,
          })
          .where(eq(applicationTable.id, pair.id))

        await syncUnverifiedApplicationLead(candidate, input)

        // Same rate-limit gate as the pending arm: cap spent -> limit_reached,
        // floor running -> silent reuse (old link still works), otherwise
        // mint + email a fresh link.
        const ledger = await confirmEmailLedger(tx, pair.id)

        if (ledger.capReached) {
          return {
            outcome: "pending_refreshed",
            status: "pending",
            snapshotChanged: true,
            ...context,
            applicationId: pair.id,
            canManage: false,
            resendLimitReached: true,
            resendRetryAfterSeconds: ledger.capRetryAfterSeconds,
          }
        }

        if (ledger.floorRemainingMs > 0) {
          return {
            outcome: "pending_refreshed",
            status: "pending",
            snapshotChanged: true,
            ...context,
            resendCooldownSeconds: Math.ceil(ledger.floorRemainingMs / 1000),
            applicationId: pair.id,
            canManage: false,
          }
        }

        const confirmToken = await mintConfirmToken(tx, pair.id)
        return {
          outcome: "restarted",
          status: "pending",
          snapshotChanged: true,
          ...context,
          applicationId: pair.id,
          canManage: false,
          confirmToken,
          resendCooldownSeconds: Math.ceil(CONFIRM_RESEND_FLOOR_MS / 1000),
        }
      }

      case "expired": {
        // A trusted browser already proved this email, so an expired row
        // can be revived straight to confirmed — no email, no token (P11).
        if (await isTrustedBrowser(sessionCookieToken, candidate.id)) {
          const now = new Date().toISOString()
          await tx
            .update(applicationTable)
            .set({
              applicantName: input.name,
              applicantPhone: input.phone,
              notes: input.notes ?? null,
              // A resubmit that brings no file keeps the resume already on
              // the row — the form is blank on a repeat apply, and losing
              // the file to an omission would be silent data loss.
              resumeKey: input.resumeKey ?? pair.resumeKey,
              resumeFileName: input.resumeKey
                ? (input.resumeFileName ?? null)
                : pair.resumeFileName,
              assetId: input.resumeKey
                ? (await tx
                    .insert(assetTable)
                    .values({
                      assetKey: input.resumeKey,
                      assetFilename: input.resumeFileName ?? null,
                      resourceType: "raw",
                      deliveryType: "authenticated",
                    })
                    .returning())[0]?.id ?? pair.assetId
                : pair.assetId,
              confirmationStatus: "confirmed",
              confirmedAt: now,
            })
            .where(eq(applicationTable.id, pair.id))
          await tx
            .update(candidateTable)
            .set({ hasConfirmedApplication: true, name: input.name, phone: input.phone })
            .where(eq(candidateTable.id, candidate.id))
          return {
            outcome: "confirmed_instantly",
            status: "confirmed",
            ...context,
            applicationId: pair.id,
            canManage: true,
          }
        }

        // Window lapsed — restart, not rejection. The same row recycles
        // back to pending; the fresh submission becomes the snapshot.
        await tx
          .update(applicationTable)
          .set({
            applicantName: input.name,
            applicantPhone: input.phone,
            notes: input.notes ?? null,
            resumeKey: input.resumeKey ?? pair.resumeKey,
            resumeFileName: input.resumeKey
              ? (input.resumeFileName ?? null)
              : pair.resumeFileName,
            assetId: input.resumeKey
              ? (await tx
                  .insert(assetTable)
                  .values({
                    assetKey: input.resumeKey,
                    assetFilename: input.resumeFileName ?? null,
                    resourceType: "raw",
                    deliveryType: "authenticated",
                  })
                  .returning())[0]?.id ?? pair.assetId
              : pair.assetId,
            confirmationStatus: "pending",
            confirmedAt: null,
          })
          .where(eq(applicationTable.id, pair.id))

        // Keep the unverified application-sourced candidate row in step
        // with the latest submission (not just the application snapshot).
        await syncUnverifiedApplicationLead(candidate, input)

        const confirmToken = await mintConfirmToken(tx, pair.id)
        return {
          outcome: "restarted",
          status: "pending",
          jobTitle: job.title,
          organizationName: job.organizationName,
          applicationId: pair.id,
          canManage: await isTrustedBrowser(sessionCookieToken, candidate.id),
          confirmToken,
          // An expired link is outside any floor by definition — this
          // mint starts a fresh one.
          resendCooldownSeconds: Math.ceil(CONFIRM_RESEND_FLOOR_MS / 1000),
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
              notes: input.notes ?? null,
              // A resubmit that brings no file keeps the resume already on
              // the row — the form is blank on a repeat apply, and losing
              // the file to an omission would be silent data loss.
              resumeKey: input.resumeKey ?? pair.resumeKey,
              resumeFileName: input.resumeKey
                ? (input.resumeFileName ?? null)
                : pair.resumeFileName,
              assetId: input.resumeKey
                ? (await tx
                    .insert(assetTable)
                    .values({
                      assetKey: input.resumeKey,
                      assetFilename: input.resumeFileName ?? null,
                      resourceType: "raw",
                      deliveryType: "authenticated",
                    })
                    .returning())[0]?.id ?? pair.assetId
                : pair.assetId,
              confirmationStatus: "confirmed",
              confirmedAt: now,
            })
            .where(eq(applicationTable.id, pair.id))
          await tx
            .update(candidateTable)
            .set({ hasConfirmedApplication: true, name: input.name, phone: input.phone })
            .where(eq(candidateTable.id, candidate.id))
          // Upgraded BY a trusted session — this browser owns the row.
          return {
            outcome: "confirmed_instantly",
            status: "confirmed",
            ...context,
            applicationId: pair.id,
            canManage: true,
          }
        }

        const resumeChanged =
          input.resumeKey !== null && input.resumeKey !== pair.resumeKey
        const snapshotChanged =
          input.name !== pair.applicantName ||
          input.phone !== pair.applicantPhone ||
          (input.notes ?? null) !== pair.notes ||
          resumeChanged

        if (snapshotChanged) {
          // The pending row is THEIR draft — a resubmit that differs is
          // an update, not a duplicate. Admin fields (stage/status) stay.
          await tx
            .update(applicationTable)
            .set({
              applicantName: input.name,
              applicantPhone: input.phone,
              notes: input.notes ?? null,
              ...(resumeChanged && {
                resumeKey: input.resumeKey,
                resumeFileName: input.resumeFileName ?? null,
                // Same rule as every other write path: a new upload becomes a
                // new asset row. Without this, assetId kept pointing at the
                // previous file, so `resumeVersion` never changed and the
                // browser kept serving the old PDF from its 10-minute cache.
                assetId: input.resumeKey
                  ? (await tx
                      .insert(assetTable)
                      .values({
                        assetKey: input.resumeKey,
                        assetFilename: input.resumeFileName ?? null,
                        resourceType: "raw",
                        deliveryType: "authenticated",
                      })
                      .returning())[0]?.id ?? pair.assetId
                  : pair.assetId,
              }),
            })
            .where(eq(applicationTable.id, pair.id))
        }

        // Keep the unverified application-sourced candidate row in step
        // with the latest submission (not just the application snapshot).
        await syncUnverifiedApplicationLead(candidate, input)

        // Rate-limit gate (see the header comment). The ledger counts
        // the confirm emails this application has ACTUALLY received and
        // answers two questions:
        //
        //   * floor still running? -> the candidate is within a minute of
        //     the last email (double-click / double-submit). The link
        //     that just went out is live, so reuse it: no mint, no mail.
        //   * rolling-day cap spent? -> too many emails already; the
        //     candidate is told when a slot frees up instead of being
        //     left waiting on a button that will never fire.
        //
        // Otherwise this submit SHIPS a fresh link: the old rule left a
        // candidate who lost the email without any recovery for up to an
        // hour, which is the "repeat submit is swallowed" bug.
        const ledger = await confirmEmailLedger(tx, pair.id)

        if (ledger.capReached) {
          return {
            outcome: "pending_refreshed",
            status: "pending",
            snapshotChanged,
            jobTitle: job.title,
            organizationName: job.organizationName,
            applicationId: pair.id,
            canManage: await isTrustedBrowser(sessionCookieToken, candidate.id),
            // Honest "no" instead of a dead countdown: the panel says
            // today's limit is spent and when it resets.
            resendLimitReached: true,
            resendRetryAfterSeconds: ledger.capRetryAfterSeconds,
          }
        }

        if (ledger.floorRemainingMs > 0) {
          // Inside the floor: "your earlier link still works".
          // resendCooldownSeconds carries the server-truth remainder so
          // the panel's button restores its countdown even after a page
          // refresh.
          return {
            outcome: "pending_refreshed",
            status: "pending",
            snapshotChanged,
            jobTitle: job.title,
            organizationName: job.organizationName,
            resendCooldownSeconds: Math.ceil(ledger.floorRemainingMs / 1000),
            applicationId: pair.id,
            canManage: await isTrustedBrowser(
              sessionCookieToken,
              candidate.id
            ),
          }
        }

        const confirmToken = await mintConfirmToken(tx, pair.id)
        return {
          outcome: "pending_refreshed",
          status: "pending",
          snapshotChanged,
          jobTitle: job.title,
          organizationName: job.organizationName,
          applicationId: pair.id,
          canManage: await isTrustedBrowser(sessionCookieToken, candidate.id),
          confirmToken,
          resendCooldownSeconds: Math.ceil(CONFIRM_RESEND_FLOOR_MS / 1000),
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
      // Locked: the last DELIVERED email went out less than a minute
      // ago (the floor). retryAfterSeconds is the server-truth remainder
      // for the button countdown — no mint, no email.
      outcome: "cooldown"
      status: "pending"
      jobTitle: string
      organizationName: string
      retryAfterSeconds: number
    }
  | {
      // The rolling-day cap is spent: this application has already had
      // the maximum number of confirm emails in the last 24h. No mint,
      // no email — and the answer says WHEN a slot frees up, so the
      // panel can tell the candidate instead of leaving a dead button.
      outcome: "limit_reached"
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
        // Same ledger the submit path uses: the confirm emails this
        // application has actually received decide whether another one
        // may go out.
        //
        //   * cap spent     -> `limit_reached`, with the time a slot
        //     frees up (no mint, no email, an honest answer).
        //   * floor running -> `cooldown`, with the server-truth
        //     remainder for the button countdown (no mint, no email).
        //   * otherwise     -> mint + email a fresh link.
        const ledger = await confirmEmailLedger(tx, pair.id)

        if (ledger.capReached) {
          return {
            outcome: "limit_reached",
            status: "pending",
            jobTitle: job.title,
            organizationName: job.organizationName,
            retryAfterSeconds: ledger.capRetryAfterSeconds,
          }
        }

        if (ledger.floorRemainingMs > 0) {
          return {
            outcome: "cooldown",
            status: "pending",
            jobTitle: job.title,
            organizationName: job.organizationName,
            retryAfterSeconds: Math.ceil(ledger.floorRemainingMs / 1000),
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

        const confirmToken = await mintConfirmToken(tx, pair.id)
        return {
          outcome: "resent",
          status: "pending",
          jobTitle: job.title,
          organizationName: job.organizationName,
          applicantName: pair.applicantName,
          applicationId: pair.id,
          confirmToken,
          resendCooldownSeconds: Math.ceil(CONFIRM_RESEND_FLOOR_MS / 1000),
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
      // The rolling-day cap is spent: no further link can be emailed
      // until a slot frees up.
      resendLimitReached?: boolean
      // Seconds until the cap frees a slot (server truth).
      resendRetryAfterSeconds?: number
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
  // unexpired) link, and what does the rate limit say about another
  // email? The ledger is read here too, so a refreshed panel renders the
  // button already locked (or already spent) instead of learning it on
  // the first click.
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
  const ledger = await confirmEmailLedger(db, pair.id)
  if (ledger.capReached) {
    return {
      outcome: "pending",
      status: "pending",
      emailSent: Boolean(liveToken),
      resendLimitReached: true,
      resendRetryAfterSeconds: ledger.capRetryAfterSeconds,
      ...context,
    }
  }
  if (!liveToken) {
    return { outcome: "pending", status: "pending", emailSent: false, ...context }
  }
  return {
    outcome: "pending",
    status: "pending",
    emailSent: true,
    ...(ledger.floorRemainingMs > 0
      ? { resendCooldownSeconds: Math.ceil(ledger.floorRemainingMs / 1000) }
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
    // The confirmed application — lets the success screen link straight
    // into the session-authed review page (no emailed token needed).
    applicationId: string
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
      applicationId: linkRow.application.id,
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
  // Verification state of THIS application: `pending` until the
  // candidate confirms it, `confirmed` after. `declined` / `expired`
  // never reach this payload — those are refused earlier (409 / 410).
  confirmationStatus: (typeof applicationTable.confirmationStatus.enumValues)[number]
  // When the application was created (candidate-visible "applied on").
  appliedAt: string
  name: string
  phone: string
  notes: string | null
  // Whether a private resume is attached. The key itself never leaves the
  // server: the review page only needs to know whether to offer the
  // preview/download button, and the bytes come from a session-authed route.
  hasResume: boolean
  // Original upload filename (display-only). Null for resumes stored before
  // it was recorded; the edit form falls back to "<name> - Resume.pdf".
  resumeFileName: string | null
  // Non-sensitive cache-bust token (asset id): changes when a new resume is
  // attached, so the view page can bust the browser cache after an edit.
  resumeVersion: string | null
  jobTitle: string
  organizationName: string
  // The job's public slug — the `/jobs/:slug` address of the posting.
  // The candidate needs it to re-apply after an expired application: the
  // review page has no other route back into the flow, and the job page
  // is what restarts the row (public.service.ts "restarted" outcome).
  jobPublicSlug: string | null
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
  | { state: "expired" }
  | { state: "not_found" }
  // The view LINK is live, but the application it points at was swept by
  // the expiry job: the candidate never confirmed it, so it never entered
  // the pipeline. Distinct from a dead link — the link works, their
  // application simply lapsed — so the client can say what really
  // happened instead of "this link isn't working anymore".
  | {
      state: "application_expired"
      jobPublicSlug: string | null
      organizationName: string
      jobTitle: string
    }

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
      | { state: "not_found" }
      | { state: "expired" }
      | {
          state: "application_expired"
          jobPublicSlug: string | null
          organizationName: string
          jobTitle: string
        }
    > {
      const [linkRow] = await tx
        .select({
          applicationId: applicationTokenTable.applicationId,
          purpose: applicationTokenTable.purpose,
          expiresAt: applicationTokenTable.expiresAt,
          candidateId: applicationTable.candidateId,
          confirmationStatus: applicationTable.confirmationStatus,
          jobPublicSlug: jobTable.publicSlug,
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
      // The LINK is fine, but the application it points at was swept by
      // the expiry job — the candidate never confirmed it, so it never
      // entered the pipeline. Minting a session here would hand them a
      // door into a dead application (and a 90-day cookie into the
      // bargain), so refuse: the client explains what happened and
      // offers the way back — re-apply from the job page.
      if (linkRow.confirmationStatus === "expired") {
        return {
          state: "application_expired",
          jobPublicSlug: linkRow.jobPublicSlug,
          organizationName: linkRow.organizationName,
          jobTitle: linkRow.jobTitle,
        }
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
      // The application-expired case carries the job it belonged to, so
      // the client can offer "apply again" on the right posting.
      return credentials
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
  // Swept by the expiry job: the confirmation window lapsed before the
  // candidate confirmed, so the application never entered the pipeline.
  // A leftover session may not read it either — the row is out of the
  // org's views, and the candidate's way back is to re-apply from the
  // job page (which restarts the same row).
  | { state: "expired"; jobPublicSlug: string | null; organizationName: string; jobTitle: string }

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
      notes: applicationTable.notes,
      resumeKey: applicationTable.resumeKey,
      resumeFileName: applicationTable.resumeFileName,
      assetId: applicationTable.assetId,
      jobTitle: jobTable.title,
      organizationName: organizationTable.name,
      jobPublicSlug: jobTable.publicSlug,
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

  // Cancelled ("I didn't apply"): the candidate keeps the session, but
  // the application left the org's pipeline and its emailed access died
  // with the decline claim — a leftover session may not read it either.
  if (application.confirmationStatus === "declined") {
    return { state: "declined" }
  }
  // Swept by the expiry job: same reasoning as `declined`, one step
  // earlier. The candidate never confirmed it, so the org never saw it;
  // the session must not keep handing them a live view of a dead
  // application (the page would read "confirmed" and lie).
  if (application.confirmationStatus === "expired") {
    return {
      state: "expired",
      jobPublicSlug: application.jobPublicSlug,
      organizationName: application.organizationName,
      jobTitle: application.jobTitle,
    }
  }

  return {
    state: "ok",
    application: {
      id: application.id,
      status: application.status,
      confirmationStatus: application.confirmationStatus,
      appliedAt: new Date(application.createdAt).toISOString(),
      name: application.applicantName,
      phone: application.applicantPhone,
      notes: application.notes,
      hasResume: Boolean(application.resumeKey),
      resumeFileName: application.resumeFileName,
      resumeVersion: application.assetId,
      jobTitle: application.jobTitle,
      organizationName: application.organizationName,
      jobPublicSlug: application.jobPublicSlug,
    },
  }
}

// ---------------------------------------------------------------
// Resume access for the review/edit page. Same session + ownership gate
// as the GET/PATCH above, but returns the private key and the owning org
// so the route can sign an upload or stream the bytes. The key never
// reaches the browser.
// ---------------------------------------------------------------
export type OwnApplicationResumeContext =
  | {
      state: "ok"
      applicantName: string
      resumeKey: string | null
      resumeFileName: string | null
      organizationId: string
      assetId: string | null
      assetBytes: number | null
      resourceType: string | null
      deliveryType: string | null
    }
  | { state: "session_invalid" | "forbidden" | "declined" | "expired" }

export async function getOwnApplicationResumeContext(
  sessionCookieToken: string,
  applicationId: string
): Promise<OwnApplicationResumeContext> {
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
      applicantName: applicationTable.applicantName,
      resumeKey: applicationTable.resumeKey,
      resumeFileName: applicationTable.resumeFileName,
      confirmationStatus: applicationTable.confirmationStatus,
      organizationId: jobTable.organizationId,
      assetId: applicationTable.assetId,
      assetBytes: assetTable.assetBytes,
      resourceType: assetTable.resourceType,
      deliveryType: assetTable.deliveryType,
    })
    .from(applicationTable)
    .innerJoin(jobTable, eq(applicationTable.jobId, jobTable.id))
    .leftJoin(assetTable, eq(applicationTable.assetId, assetTable.id))
    .where(
      and(
        eq(applicationTable.id, applicationId),
        eq(applicationTable.candidateId, session.candidateId)
      )
    )
    .limit(1)
  if (!application) return { state: "forbidden" }
  if (application.confirmationStatus === "declined") {
    return { state: "declined" }
  }
  if (application.confirmationStatus === "expired") {
    return { state: "expired" }
  }

  return {
    state: "ok",
    applicantName: application.applicantName,
    resumeKey: application.resumeKey,
    resumeFileName: application.resumeFileName,
    organizationId: application.organizationId,
    assetId: application.assetId,
    assetBytes: application.assetBytes,
    resourceType: application.resourceType,
    deliveryType: application.deliveryType,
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
  | {
      state: "ok"
      application: Omit<
        ViewedApplication,
        "jobTitle" | "organizationName" | "jobPublicSlug"
      >
      // Internal, never serialized: the resume this edit replaced, so the
      // route can best-effort purge it after the transaction commits.
      replacedResumeKey?: string
    }
  | { state: "session_invalid" }
  | { state: "forbidden" }
  // The submitted resumeKey is not inside the application's org folder.
  | { state: "invalid_resume" }
  // Cancelled via the emailed decline link: edits are refused even for
  // a leftover live session — a declined row is frozen, otherwise quiet
  // edits would resurface if an admin re-linked the candidate later.
  | { state: "declined" }
  // Swept by the expiry job: frozen for the same reason. An expired row
  // never entered the pipeline, and a quiet edit on it would resurface
  // the moment an admin re-linked the candidate — a stale snapshot
  // pretending to be the candidate's latest word.
  | { state: "expired"; jobPublicSlug: string | null; jobTitle: string | null; organizationName: string | null }

export async function updateOwnApplication(
  sessionCookieToken: string,
  applicationId: string,
  input: CandidateApplicationUpdateInput
): Promise<UpdateOwnApplicationResult> {
  const result = await db.transaction(async (tx): Promise<UpdateOwnApplicationResult> => {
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

    // Cancelled ("I didn't apply"): frozen. A declined row is hidden
    // from the org and its emailed access died with the decline claim;
    // a leftover live session must not edit it either.
    if (application.confirmationStatus === "declined") {
      return { state: "declined" }
    }
    // Swept by the expiry job: frozen for the same reason — the row is
    // out of every pipeline view, so edits on it are edits on a ghost.
    if (application.confirmationStatus === "expired") {
      return { state: "expired", ...(await jobContextFor(tx, application.id)) }
    }

    // The upload signature is minted for this application's org, but the
    // PATCH body is client-controlled: reject a key from anywhere else
    // before it can be attached.
    if (input.resumeKey) {
      const [job] = await tx
        .select({ organizationId: jobTable.organizationId })
        .from(jobTable)
        .where(eq(jobTable.id, application.jobId))
        .limit(1)
      if (
        !job ||
        !isResumeKeyForOrganization(input.resumeKey, job.organizationId)
      ) {
        return { state: "invalid_resume" }
      }
    }

    const previousResumeKey = application.resumeKey

    const [updated] = await tx
      .update(applicationTable)
      .set({
        ...(input.name !== undefined && { applicantName: input.name }),
        ...(input.phone !== undefined && { applicantPhone: input.phone }),
        ...(input.notes !== undefined && { notes: input.notes }),
        ...(input.resumeKey !== undefined && {
          resumeKey: input.resumeKey,
          resumeFileName: input.resumeKey
            ? (input.resumeFileName ?? null)
            : null,
          assetId: input.resumeKey
            ? (await tx
                .insert(assetTable)
                .values({
                  assetKey: input.resumeKey,
                  assetFilename: input.resumeFileName ?? null,
                  resourceType: "raw",
                  deliveryType: "authenticated",
                })
                .returning())[0]?.id ?? application.assetId
            : null,
        }),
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
        confirmationStatus: updated.confirmationStatus,
        appliedAt: new Date(updated.createdAt).toISOString(),
        name: updated.applicantName,
        phone: updated.applicantPhone,
        notes: updated.notes,
        hasResume: Boolean(updated.resumeKey),
        resumeFileName: updated.resumeFileName,
        resumeVersion: updated.assetId,
      },
      ...(previousResumeKey && previousResumeKey !== updated.resumeKey
        ? { replacedResumeKey: previousResumeKey }
        : {}),
    }
  })

  // The row is committed; the replaced asset is now unreachable. Best-effort:
  // a Cloudinary hiccup must not turn a saved edit into an error.
  if (result.state === "ok" && result.replacedResumeKey) {
    await destroyAsset(result.replacedResumeKey, "raw", "authenticated").catch(
      (err) => console.error("[resume] Cloudinary destroy failed", err)
    )
  }

  return result
}

// ---------------------------------------------------------------
// POST /applications/:applicationId/confirm — session-authed confirm.
//
// The candidate already holds a candidate session (minted from the
// emailed view link, or from the confirm link), and a session IS proof
// of inbox access — the same level the emailed confirm token carries.
// So the review page can submit a still-pending application without
// sending the candidate back to their inbox.
//
// Deliberately mints NO confirm token: `mintConfirmToken` invalidates
// live confirm rows before inserting, so minting here would kill the
// link still sitting in the candidate's email. The emailed token stays
// valid and stays idempotent — clicking it after an inline confirm
// answers 200 and re-syncs the profile from the same snapshot.
//
// Only `pending` -> `confirmed` moves. `confirmed` is a no-op (the
// review page may call this twice), `declined` is refused (frozen
// row), `expired` is refused (a swept application is not resurrected —
// the candidate applies again, which restarts the row).
// ---------------------------------------------------------------
export type ConfirmOwnApplicationResult =
  | { state: "ok"; application: ViewedApplication }
  | { state: "session_invalid" }
  | { state: "forbidden" }
  | { state: "declined" }
  | { state: "expired"; jobPublicSlug: string | null; jobTitle: string | null; organizationName: string | null }

export async function confirmOwnApplication(
  sessionCookieToken: string,
  applicationId: string
): Promise<ConfirmOwnApplicationResult> {
  return db.transaction(async (tx) => {
    const [session] = await tx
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

    // Lock the row first (same pattern as updateOwnApplication) so a
    // concurrent email-confirm and this inline confirm serialize instead
    // of interleaving writes on the same application.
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

    // Cancelled via the emailed decline link: frozen, never confirmed.
    if (application.confirmationStatus === "declined") {
      return { state: "declined" }
    }
    // Swept by the expiry job: dead rows stay dead. Recovery is a new
    // application (the apply flow recycles an expired pair back to
    // pending), never a late confirm.
    if (application.confirmationStatus === "expired") {
      return { state: "expired", ...(await jobContextFor(tx, application.id)) }
    }

    if (application.confirmationStatus === "pending") {
      const confirmedAt = new Date().toISOString()
      await tx
        .update(applicationTable)
        .set({ confirmationStatus: "confirmed", confirmedAt })
        .where(eq(applicationTable.id, applicationId))

      // Same profile-sync rule as confirmApplication: this submission's
      // snapshot is the authoritative statement about the candidate, so
      // it wins over older edits. Lock the candidate row so a concurrent
      // admin edit serializes instead of interleaving.
      await tx
        .select({ id: candidateTable.id })
        .from(candidateTable)
        .where(eq(candidateTable.id, session.candidateId))
        .limit(1)
        .for("update")

      await tx
        .update(candidateTable)
        .set({
          hasConfirmedApplication: true,
          name: application.applicantName,
          phone: application.applicantPhone,
        })
        .where(eq(candidateTable.id, session.candidateId))
    }

    // Read the settled row back with its job/org for the payload.
    const [row] = await tx
      .select({
        id: applicationTable.id,
        status: applicationTable.status,
        confirmationStatus: applicationTable.confirmationStatus,
        createdAt: applicationTable.createdAt,
        applicantName: applicationTable.applicantName,
        applicantPhone: applicationTable.applicantPhone,
        notes: applicationTable.notes,
        resumeKey: applicationTable.resumeKey,
        resumeFileName: applicationTable.resumeFileName,
        assetId: applicationTable.assetId,
        jobTitle: jobTable.title,
        organizationName: organizationTable.name,
        jobPublicSlug: jobTable.publicSlug,
      })
      .from(applicationTable)
      .innerJoin(jobTable, eq(applicationTable.jobId, jobTable.id))
      .innerJoin(
        organizationTable,
        eq(jobTable.organizationId, organizationTable.id)
      )
      .where(eq(applicationTable.id, applicationId))
      .limit(1)

    if (!row) return { state: "forbidden" }

    return {
      state: "ok",
      application: {
        id: row.id,
        status: row.status,
        confirmationStatus: row.confirmationStatus,
        appliedAt: new Date(row.createdAt).toISOString(),
        name: row.applicantName,
        phone: row.applicantPhone,
        notes: row.notes,
        hasResume: Boolean(row.resumeKey),
        resumeFileName: row.resumeFileName,
        resumeVersion: row.assetId,
        jobTitle: row.jobTitle,
        organizationName: row.organizationName,
        jobPublicSlug: row.jobPublicSlug,
      },
    }
  })
}

// ---------------------------------------------------------------
// POST /applications/:applicationId/decline — the session-authed
// cancellation. The candidate sitting on their own review page holds a
// session (minted from the emailed view link), and a session IS proof
// of inbox access — the same level the emailed decline token carries.
// So they can cancel without digging the email out again.
//
// Same endpoint family as the token decline below, minus the token:
// no raw credential in the URL, no anonymous clicker. The row freezes,
// every emailed link for the pair dies, and the candidate's leftover
// session is refused from then on.
// ---------------------------------------------------------------
export type DeclineOwnApplicationResult =
  | { state: "ok" }
  | { state: "session_invalid" }
  | { state: "forbidden" }
  // Already cancelled: the same settled outcome the GET/PATCH gate
  // answers with, so the client renders one cancelled panel.
  | { state: "declined" }
  // Swept by the expiry job: a dead row is not resurrected, and it is
  // not in the pipeline either — nothing to cancel.
  | { state: "expired"; jobPublicSlug: string | null; jobTitle: string | null; organizationName: string | null }

export async function declineOwnApplication(
  sessionCookieToken: string,
  applicationId: string
): Promise<DeclineOwnApplicationResult> {
  return db.transaction(async (tx) => {
    const [session] = await tx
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

    // Lock the row so a concurrent decline (here or via the emailed
    // link) serializes instead of interleaving writes on the pair.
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

    if (application.confirmationStatus === "declined") {
      return { state: "declined" }
    }
    if (application.confirmationStatus === "expired") {
      return { state: "expired", ...(await jobContextFor(tx, application.id)) }
    }

    await cancelApplication(
      tx,
      application,
      application.confirmationStatus === "confirmed"
    )

    return { state: "ok" }
  })
}

// The transaction handle, derived from db.transaction's callback type —
// the shared cancel helper below needs to run inside whichever
// transaction opened it, and the rate-limit ledger above takes the same
// handle (it may also run on the pool-level `db`, which is read-only).
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

// The posting an application belongs to: the job's public slug, its
// title and the org that owns it.
//
// Every "this application expired" answer carries it, so the client can
// say WHICH application expired and offer the way back ("apply again" on
// that exact job). The session-authenticated endpoints could get away
// without it — the client already holds the loaded application — but an
// error body that says "expired" without naming the posting is a poor
// contract, and two sources of truth for the same fact is one too many.
async function jobContextFor(
  tx: Tx,
  applicationId: string
): Promise<{
  jobPublicSlug: string | null
  jobTitle: string | null
  organizationName: string | null
}> {
  const [row] = await tx
    .select({
      jobPublicSlug: jobTable.publicSlug,
      jobTitle: jobTable.title,
      organizationName: organizationTable.name,
    })
    .from(applicationTable)
    .innerJoin(jobTable, eq(applicationTable.jobId, jobTable.id))
    .innerJoin(
      organizationTable,
      eq(jobTable.organizationId, organizationTable.id)
    )
    .where(eq(applicationTable.id, applicationId))
    .limit(1)

  return {
    jobPublicSlug: row?.jobPublicSlug ?? null,
    jobTitle: row?.jobTitle ?? null,
    organizationName: row?.organizationName ?? null,
  }
}

// The cancel tail shared by BOTH decline paths (emailed token and
// session): flip the row to `declined`, kill every live emailed link for
// the pair, and recompute the Verified badge.
//
// "Cancelling ends all emailed access for the pair": the sibling VIEW
// link dies with the decline claim (the rotation invariant guarantees
// at most one live view link exists). Both layers covered — the usedAt
// kills the token at the exchange resolver's check, and the declined
// gate refuses the candidate's leftover live session on GET/PATCH.
//
// The badge recompute runs for CONFIRMED cancellations only: a pending
// row never lit the flag (only confirmApplication and the admin
// create/promote paths set it), so cancelling one cannot change the
// count of confirmed applications left. Same confirmed-only rule as
// deleteApplication.
async function cancelApplication(
  tx: Tx,
  application: {
    id: string
    candidateId: string
    confirmationStatus: string
  },
  wasConfirmed: boolean
) {
  await tx
    .update(applicationTable)
    .set({ confirmationStatus: "declined" })
    .where(eq(applicationTable.id, application.id))

  await tx
    .update(applicationTokenTable)
    .set({ usedAt: new Date().toISOString() })
    .where(
      and(
        eq(applicationTokenTable.applicationId, application.id),
        inArray(applicationTokenTable.purpose, ["view", "decline"]),
        isNull(applicationTokenTable.usedAt)
      )
    )

  if (!wasConfirmed) return

  const [candidateRow] = await tx
    .select()
    .from(candidateTable)
    .where(eq(candidateTable.id, application.candidateId))
    .limit(1)
    .for("update")

  if (!candidateRow) return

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
  // The row was swept by the expiry job: it never reached the org, so
  // there is nothing to remove. Answering "ok" would tell the candidate
  // their application was cancelled when nothing changed — the honest
  // answer is "it already expired", plus the job so the client can offer
  // the way back.
  | {
      state: "application_expired"
      jobPublicSlug: string | null
      organizationName: string
      jobTitle: string
    }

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
        jobPublicSlug: jobTable.publicSlug,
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

    // Swept by the expiry job: the row never reached the org, so there is
    // nothing to cancel. The token still burns (single-use, as always),
    // but the answer must not claim a cancellation that never happened.
    if (linkRow.application.confirmationStatus === "expired") {
      return {
        state: "application_expired",
        jobPublicSlug: linkRow.jobPublicSlug,
        organizationName: linkRow.organizationName,
        jobTitle: linkRow.jobTitle,
      }
    }

    // `confirmed` -> `declined`: the admin-link email's cancellation.
    // `pending`   -> `declined`: the "Cancel my application" link in the
    //   CONFIRM email, which arrives before the email check ever passes —
    //   without this arm the token would burn, the candidate would be
    //   told it worked, and the row would sit in the org's Unconfirmed
    //   bucket forever. Cancelling is the same escape hatch either way:
    //   the row stays (history), it just leaves every pipeline view.
    // `expired` is left untouched (a sweeper owns that state — see the
    // arm above), and a deleted application cascades its token away, so
    // `ok` here always had a live row.
    const wasConfirmed =
      linkRow.application.confirmationStatus === "confirmed"
    if (
      wasConfirmed ||
      linkRow.application.confirmationStatus === "pending"
    ) {
      // Shared tail: flip the row, kill every live emailed link for the
      // pair (the VIEW sibling dies with the decline claim), recompute
      // the Verified badge.
      await cancelApplication(
        tx,
        {
          id: linkRow.application.id,
          candidateId: linkRow.candidate.id,
          confirmationStatus: linkRow.application.confirmationStatus,
        },
        wasConfirmed
      )
    }

    return {
      state: "ok",
      jobTitle: linkRow.jobTitle,
      organizationName: linkRow.organizationName,
      applicantName: linkRow.application.applicantName,
    }
  })
}
