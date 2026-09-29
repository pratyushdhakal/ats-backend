import { db } from "../../db/index.js"
import { candidateTable } from "../../db/schema.js"
import type { CreateCandidateInput } from "./candidate.schema.js"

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
      source: "admin"
    })
    .returning()
  return candidate
}
