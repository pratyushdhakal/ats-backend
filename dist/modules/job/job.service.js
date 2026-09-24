import { and, count, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { applicationTable, jobTable } from "../../db/schema.js";
const countWhere = (status) => sql `count(${applicationTable.jobId}) filter (where ${applicationTable.status} = ${status})`.mapWith(Number);
// Direct port of hireflow `server/services/jobs.ts` (tRPC removed, same
// org-scoped queries + same stats shape so the jobs table/cards keep working).
export async function getJobs(organizationId) {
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
        .orderBy(desc(jobTable.createdAt), desc(jobTable.id));
    return rows.map(({ totalApplications, toReview, interviewing, hired, ...job }) => ({
        ...job,
        stats: { totalApplications, toReview, interviewing, hired },
    }));
}
export async function getJobById(organizationId, jobId) {
    return db.query.jobTable.findFirst({
        where: and(eq(jobTable.id, jobId), eq(jobTable.organizationId, organizationId)),
        with: {
            applications: true,
        },
    });
}
export async function createJob(organizationId, input) {
    const [job] = await db
        .insert(jobTable)
        .values({
        organizationId,
        ...input,
    })
        .returning();
    return job;
}
export async function updateJob(organizationId, jobId, input) {
    const [updated] = await db
        .update(jobTable)
        .set({
        ...input,
    })
        .where(and(eq(jobTable.id, jobId), eq(jobTable.organizationId, organizationId)))
        .returning();
    return updated;
}
export async function deleteJob(organizationId, jobId) {
    const [deleted] = await db
        .delete(jobTable)
        .where(and(eq(jobTable.id, jobId), eq(jobTable.organizationId, organizationId)))
        .returning();
    return deleted;
}
