import { and, desc, eq } from "drizzle-orm"
import { db } from "../../db/index.js"
import { jobTable } from "../../db/schema.js"
import type { CreateJobInput, UpdateJobInput } from "./job.schema.js"

// Direct port of hireflow `server/services/jobs.ts` (tRPC removed, same
// org-scoped queries + same stats shape so the jobs table/cards keep working).
export async function getJobs(organizationId: string) {
  const jobs = await db.query.jobTable.findMany({
    where: eq(jobTable.organizationId, organizationId),
    orderBy: desc(jobTable.createdAt),
    with: {
      applications: true,
    },
  })

  return jobs.map((job) => {
    const applied = job.applications.filter((a) => a.status === "applied").length
    const interview = job.applications.filter((a) => a.status === "interview").length
    const hired = job.applications.filter((a) => a.status === "hired").length

    return {
      ...job,
      stats: {
        totalJobs: job.applications.length,
        toReview: applied,
        interviewing: interview,
        hired,
      },
    }
  })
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
