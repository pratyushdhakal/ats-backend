import { and, desc, eq, ilike, inArray, notExists, or, sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import { db } from "../../db/index.js"
import { applicationTable, candidateTable, jobTable } from "../../db/schema.js"
import { escapeLike } from "../../lib/like.js"
import { slugify } from "../../lib/slugify.js"
import { toApplicationSummary } from "../application/application.service.js"
import type { CreateJobInput, GetJobsQuery, UpdateJobInput } from "./job.schema.js"

// Stats mirror the applications list: pending (unverified) public applies
// are not part of the pipeline yet, so every count ignores them.
const countWhere = (
  status: (typeof applicationTable.status.enumValues)[number]
) =>
  sql<number>`count(${applicationTable.jobId}) filter (where ${applicationTable.status} = ${status} and ${applicationTable.confirmationStatus} = 'confirmed')`.mapWith(
    Number
  )

const countConfirmed = sql<number>`count(${applicationTable.jobId}) filter (where ${applicationTable.confirmationStatus} = 'confirmed')`.mapWith(
  Number
)

// List responses come in two shapes, chosen per request so payloads stay
// lean:
// - jobs page (no ?excludeCandidateId=): every field the card, share link
//   and edit dialog read, plus the pipeline stats (the LEFT JOIN/GROUP BY
//   bucket). Columns no UI reads (organizationId, updatedAt) are dropped.
// - link picker (?excludeCandidateId=): id/title/status only (+ the pair
//   chip so Pending/Declined/Expired rows link consciously) — no stats, so
//   the ENTIRE LEFT JOIN + GROUP BY goes away with them.
type PairConfirmationStatus =
  (typeof applicationTable.confirmationStatus.enumValues)[number]

export type JobWithStats = Omit<
  typeof jobTable.$inferSelect,
  "organizationId" | "updatedAt"
> & {
  stats: {
    totalApplications: number
    toReview: number
    interviewing: number
    hired: number
  }
}

export type JobPickerRow = Pick<
  typeof jobTable.$inferSelect,
  "id" | "title" | "status"
> & {
  linkedConfirmationStatus: PairConfirmationStatus | null
}

export async function getJobs(
  organizationId: string,
  // Note: `GetJobsQuery` output always carries a `q` key (zod transform
  // keeps the key, empty -> undefined), so the default spells it out.
  filter: GetJobsQuery
): Promise<JobPickerRow[] | JobWithStats[]> {
  // `filter.q` arrives pre-normalized by getJobsQuerySchema (trimmed,
  // empty -> undefined) — matched case-insensitively against title +
  // location + id::text (partial uuid, same as hireflow client includes()).
  // ILIKE may target unprojected columns (location / id) — legal SQL.
  const qPattern = filter.q ? `%${escapeLike(filter.q)}%` : undefined
  const where = and(
    eq(jobTable.organizationId, organizationId),
    filter.status ? eq(jobTable.status, filter.status) : undefined,
    filter.workType ? eq(jobTable.workType, filter.workType) : undefined,
    filter.excludeCandidateId
      ? notExists(
          db
            .select()
            .from(applicationTable)
            .where(
              and(
                eq(applicationTable.jobId, jobTable.id),
                eq(
                  applicationTable.candidateId,
                  filter.excludeCandidateId
                ),
                // Pending public applies stay hidden from the org, so
                // they must not hide the job from the link picker.
                eq(applicationTable.confirmationStatus, "confirmed")
              )
            )
        )
      : undefined,
    qPattern
      ? or(
        ilike(jobTable.title, qPattern),
        ilike(jobTable.location, qPattern),
        ilike(sql`${jobTable.id}::text`, qPattern)
      )
      : undefined
  )

  // Link picker (?excludeCandidateId=): no stats rating, no join. One
  // indexed pair lookup chips rows that already hold a non-confirmed
  // (job, this candidate) application; confirmed pairs are gone via the
  // anti-join above, so a non-null chip is pending / declined / expired.
  if (filter.excludeCandidateId) {
    const rows = await db
      .select({
        id: jobTable.id,
        title: jobTable.title,
        status: jobTable.status,
      })
      .from(jobTable)
      .where(where)
      .orderBy(desc(jobTable.createdAt), desc(jobTable.id))

    const pairRows = await db
      .select({
        jobId: applicationTable.jobId,
        confirmationStatus: applicationTable.confirmationStatus,
      })
      .from(applicationTable)
      .where(
        and(
          eq(applicationTable.candidateId, filter.excludeCandidateId),
          inArray(
            applicationTable.jobId,
            rows.map((r) => r.id)
          )
        )
      )
    const pairByJob = new Map(
      pairRows.map((p) => [p.jobId, p.confirmationStatus])
    )

    return rows.map((j) => ({
      ...j,
      linkedConfirmationStatus: pairByJob.get(j.id) ?? null,
    }))
  }

  // Page bucket: the jobs table/cards payload — this is where the LEFT
  // JOIN + GROUP BY for the stats live.
  const rows = await db
    .select({
      id: jobTable.id,
      title: jobTable.title,
      description: jobTable.description,
      status: jobTable.status,
      workType: jobTable.workType,
      location: jobTable.location,
      maxCapacity: jobTable.maxCapacity,
      publicSlug: jobTable.publicSlug,
      isPublic: jobTable.isPublic,
      createdAt: jobTable.createdAt,
      totalApplications: countConfirmed,
      toReview: countWhere("applied"),
      interviewing: countWhere("interview"),
      hired: countWhere("hired"),
    })
    .from(jobTable)
    .leftJoin(applicationTable, eq(applicationTable.jobId, jobTable.id))
    .where(where)
    .groupBy(jobTable.id)
    .orderBy(desc(jobTable.createdAt), desc(jobTable.id))

  return rows.map(
    ({ totalApplications, toReview, interviewing, hired, ...job }) => ({
      ...job,
      stats: { totalApplications, toReview, interviewing, hired },
    })
  )
}

export async function getJobById(organizationId: string, jobId: string) {
  const job = await db.query.jobTable.findFirst({
    where: and(
      eq(jobTable.id, jobId),
      eq(jobTable.organizationId, organizationId)
    ),
  })
  if (!job) return undefined

  // Same summary shape as list/create (application + job + candidate),
  // not raw `with: { applications: true }` rows — keeps one frontend type.
  const rows = await db
    .select({
      application: applicationTable,
      candidate: candidateTable,
    })
    .from(applicationTable)
    .innerJoin(
      candidateTable,
      eq(applicationTable.candidateId, candidateTable.id)
    )
    .where(
      and(
        eq(applicationTable.jobId, job.id),
        eq(candidateTable.organizationId, organizationId),
        eq(applicationTable.confirmationStatus, "confirmed")
      )
    )
    .orderBy(desc(applicationTable.createdAt), desc(applicationTable.id))

  return {
    ...job,
    applications: rows.map(({ application, candidate }) =>
      toApplicationSummary(application, job, candidate)
    ),
  }
}

export async function createJob(organizationId: string, input: CreateJobInput) {
  // Single-write version of your tx idea: pre-generate the pk so the slug
  // can be derived from it without insert-null-then-update + transaction.
  const id = randomUUID()
  const publicSlug = `${slugify(input.title)}-${id.slice(0, 8)}`
  const [job] = await db
    .insert(jobTable)
    .values({
      id,
      organizationId,
      ...input,
      publicSlug,
    })
    .returning()
  return job
}

export async function updateJob(
  organizationId: string,
  jobId: string,
  input: UpdateJobInput
) {
  // publicSlug is stable by design: set once at create, never rotated on
  // title edits so shared public links don't break. UpdateJobInput carries
  // no slug field, so `...input` can't overwrite it.
  const [updated] = await db
    .update(jobTable)
    .set({
      ...input,
    })
    .where(
      and(eq(jobTable.id, jobId), eq(jobTable.organizationId, organizationId))
    )
    .returning()
  return updated
}

export async function deleteJob(organizationId: string, jobId: string) {
  const [deleted] = await db
    .delete(jobTable)
    .where(
      and(eq(jobTable.id, jobId), eq(jobTable.organizationId, organizationId))
    )
    .returning()
  return deleted
}

export type JobList = Awaited<ReturnType<typeof getJobs>>
