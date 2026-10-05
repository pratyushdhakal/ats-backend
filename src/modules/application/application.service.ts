import { and, eq } from "drizzle-orm"
import { db } from "../../db/index.js"
import {
  applicationTable,
  candidateTable,
  jobTable,
} from "../../db/schema.js"
import type { CreateApplicationInput } from "./application.schema.js"

// Admin links an existing candidate to an existing job. Both parents must
// belong to `organizationId`, else null (route -> 404).
// Applicant fields are snapshotted from the candidate row (NOT NULL columns).
// Admin links are auto-confirmed: confirmationStatus "confirmed" + confirmedAt
// + candidate.hasConfirmedApplication = true (mirrors the 0007 backfill).
// Single transaction with SELECT .. FOR UPDATE on both parents. Residual
// races are resolved by the DB: 23505 duplicate -> 409, 23503 deleted
// parent -> 404.
export async function createApplication(
  organizationId: string,
  input: CreateApplicationInput
) {
  return db.transaction(async (tx) => {
    const [[job], [candidate]] = await Promise.all([
      tx
        .select()
        .from(jobTable)
        .where(
          and(
            eq(jobTable.id, input.jobId),
            eq(jobTable.organizationId, organizationId)
          )
        )
        .limit(1)
        .for("update"),
      tx
        .select()
        .from(candidateTable)
        .where(
          and(
            eq(candidateTable.id, input.candidateId),
            eq(candidateTable.organizationId, organizationId)
          )
        )
        .limit(1)
        .for("update"),
    ])
    if (!job || !candidate) return null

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

    return { ...application, job, candidate: updatedCandidate ?? candidate }
  })
}

export type CreatedApplication = Awaited<
  ReturnType<typeof createApplication>
>
