import { and, count, desc, eq, getTableColumns, sql } from "drizzle-orm"
import { db } from "../../db/index.js"
import { applicationTable, jobTable } from "../../db/schema.js"
import type { CreateJobInput, UpdateJobInput } from "./job.schema.js"

const countWhere = (
  status: (typeof applicationTable.status.enumValues)[number]
) =>
  sql<number>`count(${applicationTable.jobId}) filter (where ${applicationTable.status} = ${status})`.mapWith(
    Number
  )

// Direct port of hireflow `server/services/jobs.ts` (tRPC removed, same
// org-scoped queries + same stats shape so the jobs table/cards keep working).
export async function getJobs(organizationId: string) {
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
    .where(eq(jobTable.organizationId, organizationId))
    .groupBy(jobTable.id)
    .orderBy(desc(jobTable.createdAt))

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
  const [job] = await db
    .insert(jobTable)
    .values({
      organizationId,
      title: input.title,
      description: input.description,
      status: input.status,
      workType: input.workType,
      location: input.location ?? null,
      maxCapacity: input.maxCapacity ?? null,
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
      location: input.location ?? null,
      maxCapacity: input.maxCapacity ?? null,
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
