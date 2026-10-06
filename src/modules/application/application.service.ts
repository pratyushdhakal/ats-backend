import { and, desc, eq } from "drizzle-orm"
import { db } from "../../db/index.js"
import {
  applicationTable,
  candidateTable,
  jobTable,
} from "../../db/schema.js"
import type {
  CreateApplicationInput,
  GetApplicationsQuery,
} from "./application.schema.js"

// Minimal DTO: exactly what hireflow uses today and nothing more.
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
        resume: input.resume ?? null,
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

    return toApplicationSummary(
      application,
      job,
      updatedCandidate ?? candidate
    )
  })
}

export type CreatedApplication = Awaited<
  ReturnType<typeof createApplication>
>

// Org-scoped list. Application has no organizationId of its own, so scope
// via both parents (job + candidate must share the same org).
// Same minimal summary shape as createApplication.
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
