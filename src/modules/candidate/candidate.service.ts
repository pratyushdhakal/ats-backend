import { and, desc, eq } from "drizzle-orm"
import { db } from "../../db/index.js"
import { candidateTable } from "../../db/schema.js"
import type {
  CreateCandidateInput,
  UpdateCandidateInput,
} from "./candidate.schema.js"

// Admin-created candidate. `source` is always "admin" here (public
// applications will create candidates with source "application").
export async function createCandidate(
  organizationId: string,
  input: CreateCandidateInput
) {
  const [candidate] = await db
    .insert(candidateTable)
    .values({
      organizationId,
      ...input,
      source: "admin",
    })
    .returning()
  return candidate
}

export async function getCandidates(organizationId: string) {
  return db.query.candidateTable.findMany({
    where: eq(candidateTable.organizationId, organizationId),
    orderBy: [desc(candidateTable.createdAt), desc(candidateTable.id)],
  })
}

export async function updateCandidate(
  organizationId: string,
  candidateId: string,
  input: UpdateCandidateInput
) {
  const [updated] = await db
    .update(candidateTable)
    .set({ ...input })
    .where(
      and(
        eq(candidateTable.id, candidateId),
        eq(candidateTable.organizationId, organizationId)
      )
    )
    .returning()
  return updated
}

export async function deleteCandidate(
  organizationId: string,
  candidateId: string
) {
  const [deleted] = await db
    .delete(candidateTable)
    .where(
      and(
        eq(candidateTable.id, candidateId),
        eq(candidateTable.organizationId, organizationId)
      )
    )
    .returning()
  return deleted
}
