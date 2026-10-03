import { and, count, desc, eq, getTableColumns, ilike, or, sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import { db } from "../../db/index.js"
import { applicationTable, jobTable } from "../../db/schema.js"
import { escapeLike } from "../../lib/like.js"
import { slugify } from "../../lib/slugify.js"
import type { CreateJobInput, GetJobsQuery, UpdateJobInput } from "./job.schema.js"

const countWhere = (
  status: (typeof applicationTable.status.enumValues)[number]
) =>
  sql<number>`count(${applicationTable.jobId}) filter (where ${applicationTable.status} = ${status})`.mapWith(
    Number
  )

// Direct port of hireflow `server/services/jobs.ts` (tRPC removed, same
// org-scoped queries + same stats shape so the jobs table/cards keep working).

export async function getJobs(
  organizationId: string,
  // Note: `GetJobsQuery` output always carries a `q` key (zod transform
  // keeps the key, empty -> undefined), so the default spells it out.
  filter: GetJobsQuery
) {
  // `filter.q` arrives pre-normalized by getJobsQuerySchema (trimmed,
  // empty -> undefined) — matched case-insensitively against title +
  // location + id::text (partial uuid, same as hireflow client includes()).
  const qPattern = filter.q ? `%${escapeLike(filter.q)}%` : undefined
  const rows = await db
    .select({
      ...getTableColumns(jobTable),
      totalApplications: count(applicationTable.jobId),
      toReview: countWhere("applied"),
      interviewing: countWhere("interview"),
      hired: countWhere("hired"),
    })
    .from(jobTable)
    .leftJoin(applicationTable, eq(applicationTable.jobId, jobTable.id))
    .where(
      and(
        eq(jobTable.organizationId, organizationId),
        filter.status ? eq(jobTable.status, filter.status) : undefined,
        qPattern
          ? or(
            ilike(jobTable.title, qPattern),
            ilike(jobTable.location, qPattern),
            ilike(sql`${jobTable.id}::text`, qPattern)
          )
          : undefined
      )
    )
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
  return db.query.jobTable.findFirst({
    where: and(
      eq(jobTable.id, jobId),
      eq(jobTable.organizationId, organizationId)
    ),
    with: {
      applications: true,
    },
  })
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
export type JobWithStats = JobList[number]
