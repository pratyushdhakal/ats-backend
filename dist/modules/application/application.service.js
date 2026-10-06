import { and, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { applicationTable, candidateTable, jobTable, } from "../../db/schema.js";
// Admin link of an existing candidate to an existing job. Both rows must
// belong to `organizationId`, otherwise returns null (route -> 404), so a
// cross-org id can never create a link.
// Applicant name/email/phone are snapshotted from the candidate row because
// the `application` table requires applicant_name/applicant_email NOT NULL.
// Runs in a single transaction with SELECT .. FOR UPDATE on both parents,
// so a concurrent job/candidate delete blocks instead of slipping between
// the check and the insert. Two remaining concurrent-write outcomes are
// resolved by the DB, not by app code:
//   - duplicate (jobId, candidateId) -> 23505 unique violation (route -> 409)
//   - parent deleted just before insert -> 23503 FK violation (route -> 404)
export async function createApplication(organizationId, input) {
    return db.transaction(async (tx) => {
        const [[job], [candidate]] = await Promise.all([
            tx
                .select()
                .from(jobTable)
                .where(and(eq(jobTable.id, input.jobId), eq(jobTable.organizationId, organizationId)))
                .limit(1)
                .for("update"),
            tx
                .select()
                .from(candidateTable)
                .where(and(eq(candidateTable.id, input.candidateId), eq(candidateTable.organizationId, organizationId)))
                .limit(1)
                .for("update"),
        ]);
        if (!job || !candidate)
            return null;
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
        })
            .returning();
        return { ...application, job, candidate };
    });
}
