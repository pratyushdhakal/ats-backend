import { and, count, desc, eq, getTableColumns, sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import { db } from "../../db/index.js"
import { applicationTable, jobTable } from "../../db/schema.js"
import type { JobStatus } from "../../lib/job-options.js"
import type { CreateJobInput, UpdateJobInput } from "./job.schema.js"

const countWhere = (
  status: (typeof applicationTable.status.enumValues)[number]
) =>
  sql<number>`count(${applicationTable.jobId}) filter (where ${applicationTable.status} = ${status})`.mapWith(
    Number
  )

// Direct port of hireflow `server/services/jobs.ts` (tRPC removed, same
// org-scoped queries + same stats shape so the jobs table/cards keep working).
export function slugify(title: string) {
  const base = title
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
  return base || "job"
}

export async function getJobs(
  organizationId: string,
  filter: { status?: JobStatus } = {}
) {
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
        filter.status ? eq(jobTable.status, filter.status) : undefined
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
