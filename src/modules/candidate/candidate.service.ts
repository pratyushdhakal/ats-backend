import {
  and,
  asc,
  desc,
  eq,
  ilike,
  notExists,
  or,
} from "drizzle-orm"
import { db } from "../../db/index.js"
import { escapeLike } from "../../lib/like.js"
import { applicationTable, candidateTable } from "../../db/schema.js"
import type {
  CreateCandidateInput,
  GetCandidatesQuery,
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

export async function getCandidates(
  organizationId: string,
  filter?: GetCandidatesQuery
) {
  // Server-side sort (?sort=name|email|phone|createdAt&order=asc|desc).
  // No ?sort= -> unchanged createdAt desc. `id` desc always trails as the
  // stable tiebreaker so equal names/dates keep a deterministic order.
  const sortColumn =
    filter?.sort === "name"
      ? candidateTable.name
      : filter?.sort === "email"
        ? candidateTable.email
        : filter?.sort === "phone"
          ? candidateTable.phone
          : filter?.sort === "createdAt"
            ? candidateTable.createdAt
            : null
  // ?q= arrives pre-normalized by getCandidatesQuerySchema (trimmed,
  // empty -> undefined) — matched case-insensitively against name + email +
  // phone (no id: searches target human fields; email is already the
  // unique handle), wildcard-escaped so % _ \ are matched literally.
  const qPattern = filter?.q ? `%${escapeLike(filter.q)}%` : undefined
  return db
    .select()
    .from(candidateTable)
    .where(
      and(
        eq(candidateTable.organizationId, organizationId),
        filter?.excludeJobId
          ? notExists(
              db
                .select()
                .from(applicationTable)
                .where(
                  and(
                    eq(applicationTable.candidateId, candidateTable.id),
                    eq(applicationTable.jobId, filter.excludeJobId),
                    // Only confirmed links hide a candidate from the picker:
                    // a pending public apply is invisible to the org, so the
                    // admin must still be able to link the pair.
                    eq(applicationTable.confirmationStatus, "confirmed")
                  )
                )
            )
          : undefined,
        qPattern
          ? or(
              ilike(candidateTable.name, qPattern),
              ilike(candidateTable.email, qPattern),
              ilike(candidateTable.phone, qPattern)
            )
          : undefined
      )
    )
    .orderBy(
      sortColumn
        ? (filter?.order === "asc" ? asc(sortColumn) : desc(sortColumn))
        : desc(candidateTable.createdAt),
      desc(candidateTable.id)
    )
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
