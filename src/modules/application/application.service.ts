import { and, desc, eq, inArray } from "drizzle-orm"
import { db } from "../../db/index.js"
import {
  applicationTable,
  assetTable,
  candidateTable,
  jobTable,
} from "../../db/schema.js"
import type {
  CreateApplicationInput,
  GetApplicationsQuery,
} from "./application.schema.js"

// Minimal DTO: what hireflow uses today plus the two fields the upcoming
// application details view needs (hasResume, source). Notes stay server-side.
// The Cloudinary key/filename live in the asset row and never leave the server.
// List table (applications-table.tsx): job.id + candidate.id (row key),
// candidate.name/email, job.title, status, createdAt.
// Link dialogs (link-candidate/job-dialog.tsx): data.candidate.name,
// data.job.title for the success toast.
// Keep list + create shapes identical so queries.ts needs one type.
// Exported so getJobById can return the same shape instead of raw
// `with: { applications: true }` rows (type drift).
export function toApplicationSummary(
  application: typeof applicationTable.$inferSelect,
  job: typeof jobTable.$inferSelect,
  candidate: typeof candidateTable.$inferSelect
) {
  return {
    id: application.id,
    status: application.status,
    source: application.source,
    // Per-row bucket so a mixed-status response (?confirmation=all)
    // can badge each row without the caller tracking which bucket it
    // fetched. Non-sensitive enum, like status/source.
    confirmationStatus: application.confirmationStatus,
    // Whether a private resume is attached. The key itself never leaves the
    // server: the UI only needs to know whether to offer preview/download.
    hasResume: application.assetId !== null,
    // Non-sensitive cache-bust token: the row's updatedAt changes whenever a
    // new resume asset is attached (assetId is written), so the browser
    // fetches fresh bytes instead of a stale cache. No asset reference leaks.
    resumeVersion: application.updatedAt,
    createdAt: application.createdAt,
    job: { id: job.id, title: job.title },
    candidate: {
      id: candidate.id,
      name: candidate.name,
      email: candidate.email,
    },
  }
}

export async function createApplication(
  organizationId: string,
  input: CreateApplicationInput
) {
  // Both parents must belong to `organizationId`, else null (route -> 404).
  // Single transaction with SELECT .. FOR UPDATE on both parents, locked
  // sequentially in a fixed order (job -> candidate). Parallel
  // Promise.all would issue both locks without a guaranteed order, so two
  // concurrent links for the same pair could lock in opposite order and
  // deadlock. Residual races: 23505 duplicate -> 409, 23503 deleted
  // parent -> 404.
  // No job.status / maxCapacity gate here by design: this is an admin-only
  // manual link (source="admin", auto-confirmed), not a public apply.
  // Enforce active-only + capacity checks on the future public endpoint.
  return db.transaction(async (tx) => {
    const [job] = await tx
      .select()
      .from(jobTable)
      .where(
        and(
          eq(jobTable.id, input.jobId),
          eq(jobTable.organizationId, organizationId)
        )
      )
      .limit(1)
      .for("update")
    if (!job) return null

    const [candidate] = await tx
      .select()
      .from(candidateTable)
      .where(
        and(
          eq(candidateTable.id, input.candidateId),
          eq(candidateTable.organizationId, organizationId)
        )
      )
      .limit(1)
      .for("update")
    if (!candidate) return null

    // A pending public application is invisible to the org, but the
    // (job, candidate) unique still forbids a second row. An explicit admin
    // link promotes it to confirmed instead of returning a duplicate error.
    const [existing] = await tx
      .select()
      .from(applicationTable)
      .where(
        and(
          eq(applicationTable.jobId, job.id),
          eq(applicationTable.candidateId, candidate.id)
        )
      )
      .limit(1)
      .for("update")

    if (existing && existing.confirmationStatus !== "confirmed") {
      // A new resume upload creates an asset row and links it; otherwise the
      // existing link (if any) is kept.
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
          )[0]?.id ?? existing.assetId
        : existing.assetId

      const [promoted] = await tx
        .update(applicationTable)
        .set({
          // The admin dialog owns these fields; undefined keeps whatever the
          // public submission already stored (its applicant snapshot).
          status: input.status,
          notes: input.notes ?? existing.notes,
          assetId: newAssetId,
          confirmationStatus: "confirmed",
          confirmedAt: new Date().toISOString(),
        })
        .where(eq(applicationTable.id, existing.id))
        .returning()

      // Promotion is the confirmation step here. Profile sync follows the
      // submission rule: a public application's snapshot is the candidate's
      // own words (last submission wins), but an admin-sourced application's
      // snapshot was copied FROM the candidate — syncing it back could
      // revert newer admin edits, so only the flag moves for those.
      const [updatedCandidate] = await tx
        .update(candidateTable)
        .set({
          hasConfirmedApplication: true,
          ...(existing.source === "application" && {
            name: existing.applicantName,
            phone: existing.applicantPhone,
          }),
        })
        .where(eq(candidateTable.id, candidate.id))
        .returning()

      return {
        ...toApplicationSummary(promoted, job, updatedCandidate ?? candidate),
        // The state the pair was in before this explicit admin link. The
        // notifier emails different copy for each case.
        promotedFrom: existing.confirmationStatus,
      }
    }

    // Still holding a row here means it is the confirmed (Active)
    // application for this pair — the (job, candidate) unique index forbids
    // a second one. Return both names so the route can name the conflict
    // instead of relying only on the 23505 catch.
    if (existing) {
      return {
        conflict: "active-application" as const,
        jobTitle: job.title,
        candidateName: candidate.name,
      }
    }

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
        applicantName: candidate.name,
        applicantEmail: candidate.email,
        applicantPhone: candidate.phone,
        status: input.status,
        notes: input.notes ?? null,
        assetId: newAssetId,
        source: "admin",
        confirmationStatus: "confirmed",
        confirmedAt: new Date().toISOString(),
      })
      .returning()

    const [updatedCandidate] = await tx
      .update(candidateTable)
      .set({ hasConfirmedApplication: true })
      .where(eq(candidateTable.id, candidate.id))
      .returning()

    return {
      ...toApplicationSummary(application, job, updatedCandidate ?? candidate),
      promotedFrom: null,
    }
  })
}

export type PromotedFrom = "pending" | "expired" | "declined" | null

// Success shape only: `createApplication` also returns the active-application
// conflict state, which must be narrowed out before handing a row to notify.
// `promotedFrom` tells the notifier which email copy to send.
export type CreatedApplication = ReturnType<typeof toApplicationSummary> & {
  promotedFrom: PromotedFrom
}

// Org-scoped list. Application has no organizationId of its own, so scope
// via both parents (job + candidate must share the same org).
// `confirmation` picks the bucket: "confirmed" (default) is the active
// pipeline, "pending" (shown as "Unconfirmed" in the UI) lists public
// applies still awaiting the emailed confirm link, "declined" shows
// applications the candidate removed via their emailed link, "expired"
// shows pending public applies whose confirm link died (flipped by the
// sweeper). Pending rows are opt-in only — they never appear in the default
// Active view, since they're not part of the pipeline until confirmed.
// "all" returns every bucket mixed (rows carry confirmationStatus);
// only the candidate detail page uses it. Same minimal summary shape
// as createApplication.
export async function getApplications(
  organizationId: string,
  filter: GetApplicationsQuery
) {
  const rows = await db
    .select({
      application: applicationTable,
      job: jobTable,
      candidate: candidateTable,
    })
    .from(applicationTable)
    .innerJoin(jobTable, eq(applicationTable.jobId, jobTable.id))
    .innerJoin(
      candidateTable,
      eq(applicationTable.candidateId, candidateTable.id)
    )
    .where(
      and(
        eq(jobTable.organizationId, organizationId),
        eq(candidateTable.organizationId, organizationId),
        // "all" = no bucket filter (candidate detail page); every
        // other value keeps the exact-bucket behavior.
        filter.confirmation === "all"
          ? undefined
          : eq(applicationTable.confirmationStatus, filter.confirmation),
        filter.status ? eq(applicationTable.status, filter.status) : undefined,
        filter.jobId ? eq(applicationTable.jobId, filter.jobId) : undefined,
        filter.candidateId
          ? eq(applicationTable.candidateId, filter.candidateId)
          : undefined
      )
    )
    .orderBy(desc(applicationTable.createdAt), desc(applicationTable.id))

  return rows.map(({ application, job, candidate }) =>
    toApplicationSummary(application, job, candidate)
  )
}

export type ApplicationList = Awaited<ReturnType<typeof getApplications>>
export type ApplicationWithRelations = ApplicationList[number]

// Resume download lookup. Application has no organizationId of its own, so
// scope through the job parent (same rule as the list). An id belonging to
// another org returns null, so the route 404s without leaking existence.
export async function getApplicationResume(
  organizationId: string,
  applicationId: string
) {
  const [row] = await db
    .select({
      applicantName: applicationTable.applicantName,
      resumeKey: assetTable.assetKey,
      resumeFileName: assetTable.assetFilename,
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
        eq(jobTable.organizationId, organizationId)
      )
    )
    .limit(1)

  return row ?? null
}

// Org-scoped hard delete. Application has no organizationId of its own, so
// scope through the job parent (same rule as getApplications: both parents
// share the org). The candidate parent inherits the job's org by app-level
// invariant (a link only ever joins two same-org parents — create + FK
// cascade keep that true), so checking the job is sufficient to block
// cross-org deletes.
// The subquery + .returning() make the scope check and the "did it exist"
// check one atomic statement: an id belonging to another org deletes 0 rows
// here and the route maps that to 404 — no cross-org existence leak.
// Mirrors createApplication's admin-input invariant: it sets the link
// candidate's hasConfirmedApplication = true, so this flips it back to false
// when the deleted application was that candidate's last one — otherwise the
// Verified badge would go stale on candidates-table.tsx. The candidate-row
// FOR UPDATE lock serializes the "any applications left?" check between two
// concurrent deletes of a candidate's last applications (READ COMMITTED only
// sees committed state, so the task is to wait for which commit wins).
export async function deleteApplication(
  organizationId: string,
  applicationId: string
) {
  return db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(applicationTable)
      .where(
        and(
          eq(applicationTable.id, applicationId),
          inArray(
            applicationTable.jobId,
            db
              .select({ id: jobTable.id })
              .from(jobTable)
              .where(eq(jobTable.organizationId, organizationId))
          )
        )
      )
      .returning()
    if (!deleted) return null

    const [candidateRow] = await tx
      .select()
      .from(candidateTable)
      .where(eq(candidateTable.id, deleted.candidateId))
      .limit(1)
      .for("update")
    // Parent gone mid-transaction (concurrent candidate delete cascading
    // rows) — the delete already happened, treat it as not-found.
    if (!candidateRow) return null

    // "Verified" means the candidate has at least one CONFIRMED application:
    // a remaining pending or declined row must not keep the flag lit (same
    // rule as declineApplication). When the candidate confirms that pending
    // application later, confirmApplication flips the flag back on.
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

    if (remaining === undefined && candidateRow.hasConfirmedApplication) {
      await tx
        .update(candidateTable)
        .set({ hasConfirmedApplication: false })
        .where(eq(candidateTable.id, candidateRow.id))
    }

    // Summary re-select so the route can return the same
    // toApplicationSummary shape as getApplications / createApplication,
    // keeping queries.ts on a single ApplicationItem type.
    const [deletedJob] = await tx
      .select()
      .from(jobTable)
      .where(eq(jobTable.id, deleted.jobId))
      .limit(1)
    const [deletedCandidate] = await tx
      .select()
      .from(candidateTable)
      .where(eq(candidateTable.id, deleted.candidateId))
      .limit(1)
    if (!deletedJob || !deletedCandidate) return null

    // The resume key lives on the asset row now. Resolve it here (inside the
    // transaction) so the route can best-effort purge the Cloudinary file —
    // the key is internal and never part of the serialized response.
    let resumeKey: string | null = null
    if (deleted.assetId) {
      const [asset] = await tx
        .select({ assetKey: assetTable.assetKey })
        .from(assetTable)
        .where(eq(assetTable.id, deleted.assetId))
        .limit(1)
      resumeKey = asset?.assetKey ?? null
    }

    return {
      application: toApplicationSummary(deleted, deletedJob, deletedCandidate),
      resumeKey,
    }
  })
}

export type DeletedApplication = Awaited<
  ReturnType<typeof deleteApplication>
>
