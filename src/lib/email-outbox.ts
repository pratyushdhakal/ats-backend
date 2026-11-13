import { and, asc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm"
import { db } from "../db/index.js"
import {
  applicationTable,
  emailOutboxTable,
  type EmailOutboxPayload,
} from "../db/schema.js"
import {
  mintCandidateLinks,
  sendApplicantAddedEmail,
} from "../modules/application/application.notify.js"
import { resend } from "./email.js"

// Polling publisher for the transactional outbox. The pattern lives in
// db/schema.ts (email_outbox): the application and the intent to email it
// commit together, and this worker turns pending rows into sends.
const POLL_INTERVAL_MS = 15_000
const BATCH_SIZE = 10
const MAX_ATTEMPTS = 6
const STALE_LOCK_MS = 5 * 60_000
const SEND_TIMEOUT_MS = 20_000

// 1m, 5m, 30m, 2h, 12h. The final (6th) attempt has no next delay: it
// either succeeds or the row is marked failed.
const BACKOFF_MS = [
  60_000,
  5 * 60_000,
  30 * 60_000,
  2 * 60 * 60_000,
  12 * 60 * 60_000,
]

// Set during shutdown so the current batch stops after the in-flight send.
let stopping = false

function isoNow(): string {
  return new Date().toISOString()
}

// Only the worker that still owns the claim may move the row to a terminal
// state. If the row was recovered and re-claimed, a late write is ignored.
function claimedRow(row: typeof emailOutboxTable.$inferSelect) {
  return and(
    eq(emailOutboxTable.id, row.id),
    eq(emailOutboxTable.status, "sending"),
    sql`${emailOutboxTable.lockedAt} = ${row.lockedAt}`
  )
}

type ApplicationGeneration = Pick<
  typeof applicationTable.$inferSelect,
  "confirmationStatus" | "confirmedAt"
>

async function getApplicationGeneration(
  applicationId: string
): Promise<ApplicationGeneration | undefined> {
  const [application] = await db
    .select({
      confirmationStatus: applicationTable.confirmationStatus,
      confirmedAt: applicationTable.confirmedAt,
    })
    .from(applicationTable)
    .where(eq(applicationTable.id, applicationId))
    .limit(1)
  return application
}

// True when the row no longer belongs to the application's current
// confirmation generation. Called before minting and again immediately
// before the send: a decline or re-link may commit while links are minted.
async function cancelIfStale(
  row: typeof emailOutboxTable.$inferSelect,
  payload: EmailOutboxPayload
): Promise<boolean> {
  const application = await getApplicationGeneration(row.applicationId)
  if (!application) {
    await cancelRow(row, "Application no longer exists")
    return true
  }
  if (application.confirmationStatus !== "confirmed") {
    await cancelRow(row, `Application is ${application.confirmationStatus}`)
    return true
  }
  if (
    payload.confirmedAt &&
    application.confirmedAt &&
    new Date(payload.confirmedAt).getTime() !==
      new Date(application.confirmedAt).getTime()
  ) {
    await cancelRow(row, "Superseded by a newer link")
    return true
  }
  return false
}

// Rows are claimed by setting status='sending' and committing BEFORE the
// network call. We never hold a database transaction open across Resend.
// SKIP LOCKED makes concurrent workers (or overlapping ticks) safe.
async function claimBatch() {
  const now = isoNow()
  return db.transaction(async (tx) => {
    const due = await tx
      .select({ id: emailOutboxTable.id })
      .from(emailOutboxTable)
      .where(
        and(
          eq(emailOutboxTable.status, "pending"),
          lte(emailOutboxTable.nextAttemptAt, now),
          lt(emailOutboxTable.attempts, MAX_ATTEMPTS)
        )
      )
      .orderBy(
        asc(emailOutboxTable.nextAttemptAt),
        asc(emailOutboxTable.createdAt)
      )
      .limit(BATCH_SIZE)
      .for("update", { skipLocked: true })

    if (due.length === 0) return []

    return tx
      .update(emailOutboxTable)
      .set({
        status: "sending",
        lockedAt: now,
        attempts: sql`${emailOutboxTable.attempts} + 1`,
        updatedAt: now,
      })
      .where(
        inArray(
          emailOutboxTable.id,
          due.map((row) => row.id)
        )
      )
      .returning()
  })
}

// A crash between claim and result leaves the row 'sending'. After the
// stale window it goes back to pending; the retry reuses the same
// idempotency key, so a send that actually reached Resend is not repeated.
// A stale row that already spent its final attempt cannot be retried, so
// it is failed instead of being made permanently unclaimable.
async function recoverStaleClaims(): Promise<void> {
  const staleBefore = new Date(Date.now() - STALE_LOCK_MS).toISOString()
  const now = isoNow()
  const stale = and(
    eq(emailOutboxTable.status, "sending"),
    lt(emailOutboxTable.lockedAt, staleBefore)
  )

  const failed = await db
    .update(emailOutboxTable)
    .set({
      status: "failed",
      lockedAt: null,
      lastError: sql`coalesce(${emailOutboxTable.lastError}, 'Retries exhausted after worker crash')`,
      payload: sql`${emailOutboxTable.payload} - 'viewUrl' - 'declineUrl'`,
      updatedAt: now,
    })
    .where(and(stale, gte(emailOutboxTable.attempts, MAX_ATTEMPTS)))
    .returning({ id: emailOutboxTable.id })

  if (failed.length > 0) {
    console.error(
      `[email-outbox] marked ${failed.length} stale row(s) failed after retries exhausted`
    )
  }

  await db
    .update(emailOutboxTable)
    .set({ status: "pending", lockedAt: null, updatedAt: now })
    .where(and(stale, lt(emailOutboxTable.attempts, MAX_ATTEMPTS)))
}

// Safety net for a row that reached the attempt cap while pending (e.g. a
// crash on the final attempt). Without this the claim query would skip it
// forever because it only selects attempts < MAX_ATTEMPTS.
async function failExhaustedPending(): Promise<void> {
  const failed = await db
    .update(emailOutboxTable)
    .set({
      status: "failed",
      lockedAt: null,
      lastError: sql`coalesce(${emailOutboxTable.lastError}, 'Retries exhausted')`,
      payload: sql`${emailOutboxTable.payload} - 'viewUrl' - 'declineUrl'`,
      updatedAt: isoNow(),
    })
    .where(
      and(
        eq(emailOutboxTable.status, "pending"),
        gte(emailOutboxTable.attempts, MAX_ATTEMPTS)
      )
    )
    .returning({ id: emailOutboxTable.id })

  if (failed.length > 0) {
    console.error(
      `[email-outbox] marked ${failed.length} exhausted row(s) failed`
    )
  }
}

async function scheduleFailure(
  row: typeof emailOutboxTable.$inferSelect,
  error: string,
  retryable: boolean
): Promise<void> {
  const now = isoNow()
  const finalAttempt = row.attempts >= MAX_ATTEMPTS

  if (retryable && !finalAttempt) {
    const delay = BACKOFF_MS[Math.min(row.attempts - 1, BACKOFF_MS.length - 1)]
    await db
      .update(emailOutboxTable)
      .set({
        status: "pending",
        lockedAt: null,
        lastError: error,
        nextAttemptAt: new Date(Date.now() + delay).toISOString(),
        updatedAt: now,
      })
      .where(claimedRow(row))
    return
  }

  const [failed] = await db
    .update(emailOutboxTable)
    .set({
      status: "failed",
      lockedAt: null,
      lastError: error,
      payload: { ...row.payload, viewUrl: undefined, declineUrl: undefined },
      updatedAt: now,
    })
    .where(claimedRow(row))
    .returning({ id: emailOutboxTable.id })

  if (failed) {
    console.error(
      `[email-outbox] email failed permanently (id=${row.id}, application=${row.applicationId}, attempts=${row.attempts}): ${error}`
    )
  }
}

async function cancelRow(
  row: typeof emailOutboxTable.$inferSelect,
  reason: string
): Promise<void> {
  const [cancelled] = await db
    .update(emailOutboxTable)
    .set({
      status: "cancelled",
      lockedAt: null,
      lastError: reason,
      payload: { ...row.payload, viewUrl: undefined, declineUrl: undefined },
      updatedAt: isoNow(),
    })
    .where(claimedRow(row))
    .returning({ id: emailOutboxTable.id })

  if (cancelled) {
    console.warn(
      `[email-outbox] email cancelled (id=${row.id}, application=${row.applicationId}): ${reason}`
    )
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Email send timed out after ${ms}ms`))
    }, ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      }
    )
  })
}

async function deliver(
  row: typeof emailOutboxTable.$inferSelect
): Promise<void> {
  try {
    if (row.type !== "applicant_added") {
      await scheduleFailure(row, `Unknown email type: ${row.type}`, false)
      return
    }

    const payload: EmailOutboxPayload = row.payload

    // The application may have been deleted (the FK cascade removes the
    // outbox row) or declined while this email sat in the queue. Never
    // send "you've been added" after the candidate cancelled. A decline +
    // re-link also creates a new confirmation generation; rows from the
    // previous generation must not send a duplicate email.
    if (await cancelIfStale(row, payload)) return

    // Mint once, then persist the raw links in the outbox payload. A
    // retry must reuse them: re-minting would rotate the live token and
    // invalidate the links in an email that already reached the candidate.
    // If either mint fails, retry without sending — a half-linked email
    // would change the payload under the same idempotency key later.
    const links =
      payload.viewUrl && payload.declineUrl
        ? payload
        : { ...payload, ...(await mintCandidateLinks(row.applicationId)) }

    if (!links.viewUrl || !links.declineUrl) {
      await scheduleFailure(row, "Could not mint candidate links", true)
      return
    }

    if (!payload.viewUrl || !payload.declineUrl) {
      const [updated] = await db
        .update(emailOutboxTable)
        .set({ payload: links, updatedAt: isoNow() })
        .where(claimedRow(row))
        .returning({ id: emailOutboxTable.id })
      if (!updated) return
    }

    // A decline or re-link may have committed while the links were minted
    // and persisted. Re-check right before the network call so the email
    // never goes out for a cancelled or superseded application.
    if (await cancelIfStale(row, payload)) return

    const result = await withTimeout(
      sendApplicantAddedEmail(
        {
          recipient: links.recipient,
          candidateName: links.candidateName,
          jobTitle: links.jobTitle,
          organizationName: links.organizationName,
          viewUrl: links.viewUrl,
          declineUrl: links.declineUrl,
        },
        `applicant-added/${row.id}`
      ),
      SEND_TIMEOUT_MS
    )

    if (result.ok) {
      await db
        .update(emailOutboxTable)
        .set({
          status: "sent",
          sentAt: isoNow(),
          lockedAt: null,
          lastError: null,
          // The links are in the delivered email; don't keep raw tokens
          // around after a successful send.
          payload: {
            ...links,
            viewUrl: undefined,
            declineUrl: undefined,
          },
          updatedAt: isoNow(),
        })
        .where(claimedRow(row))
      return
    }

    await scheduleFailure(row, result.error, result.retryable)
  } catch (err) {
    await scheduleFailure(
      row,
      err instanceof Error ? err.message : String(err),
      true
    )
  }
}

// Exported for a manual probe / future tests. Processes at most one batch.
export async function processEmailOutboxOnce(): Promise<void> {
  await recoverStaleClaims()
  await failExhaustedPending()
  if (stopping) return
  const rows = await claimBatch()
  for (const row of rows) {
    if (stopping) break
    await deliver(row)
  }
}

let timer: ReturnType<typeof setInterval> | null = null
let currentRun: Promise<void> | null = null

export function startEmailOutboxWorker(): void {
  if (!resend) {
    console.error(
      "[email-outbox] RESEND_API_KEY missing — worker not started; queued emails will wait"
    )
    return
  }
  if (timer) return
  stopping = false

  const tick = () => {
    if (currentRun) return
    currentRun = processEmailOutboxOnce()
      .catch((err) => {
        console.error("[email-outbox] tick failed:", err)
      })
      .finally(() => {
        currentRun = null
      })
  }

  tick()
  timer = setInterval(tick, POLL_INTERVAL_MS)
  // The HTTP server owns the process lifecycle; don't keep it alive just
  // for the poller.
  timer.unref()
  console.log(`[email-outbox] worker started (poll ${POLL_INTERVAL_MS}ms)`)
}

export async function stopEmailOutboxWorker(): Promise<void> {
  stopping = true
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  // Let an in-flight batch finish before the pool is drained.
  if (currentRun) {
    await currentRun.catch(() => {})
    currentRun = null
  }
}
