import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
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

// List responses come in two shapes, chosen per request so payloads stay
// lean:
// - candidates page (no ?excludeJobId=): exactly the fields the table and
//   edit dialog read (id, name, email, phone, source, verified flag,
//   createdAt) — nothing pair-related, no second query.
// - link picker (?excludeJobId=): id/name/email + the pair chip so a
//   Pending / Declined / Expired row links consciously. Confirmed pairs
//   never appear (the anti-join removed them), so a non-null chip is
//   always ✓ one of those three.
// Columns neither UI reads (organizationId, updatedAt) are never sent.
type PairConfirmationStatus =
  (typeof applicationTable.confirmationStatus.enumValues)[number]

export type CandidatesPageItem = Pick<
  typeof candidateTable.$inferSelect,
  | "id"
  | "name"
  | "email"
  | "phone"
  | "source"
  | "hasConfirmedApplication"
  | "createdAt"
>

export type CandidateWithPairStatus = Pick<
  typeof candidateTable.$inferSelect,
  "id" | "name" | "email"
> & {
  linkedConfirmationStatus: PairConfirmationStatus | null
}

export async function getCandidates(
  organizationId: string,
  filter?: GetCandidatesQuery
): Promise<CandidatesPageItem[] | CandidateWithPairStatus[]> {
  // Server-side sort (?sort=name|email|phone|createdAt&order=asc|desc).
  // No ?sort= -> unchanged createdAt desc. `id` desc always trails as the
  // stable tiebreaker so equal names/dates keep a deterministic order.
  // ORDER BY may reference columns that are not projected (e.g. sorting
  // the lean picker payload by phone) — legal SQL, same plan shape.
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
  const orderBy = [
    sortColumn
      ? (filter?.order === "asc" ? asc(sortColumn) : desc(sortColumn))
      : desc(candidateTable.createdAt),
    desc(candidateTable.id),
  ] as const
  // ?q= arrives pre-normalized by getCandidatesQuerySchema (trimmed,
  // empty -> undefined) — matched case-insensitively against name + email +
  // phone (no id: searches target human fields; email is already the
  // unique handle), wildcard-escaped so % _ \ are matched literally.
  const qPattern = filter?.q ? `%${escapeLike(filter.q)}%` : undefined
  const where = and(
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

  // Plain list: no pair context — no pair field, no second query.
  if (!filter?.excludeJobId) {
    return db
      .select({
        id: candidateTable.id,
        name: candidateTable.name,
        email: candidateTable.email,
        phone: candidateTable.phone,
        source: candidateTable.source,
        hasConfirmedApplication: candidateTable.hasConfirmedApplication,
        createdAt: candidateTable.createdAt,
      })
      .from(candidateTable)
      .where(where)
      .orderBy(...orderBy)
  }

  const rows = await db
    .select({
      id: candidateTable.id,
      name: candidateTable.name,
      email: candidateTable.email,
    })
    .from(candidateTable)
    .where(where)
    .orderBy(...orderBy)

  // One pair lookup for the whole response: the application row for
  // (candidate, this job) exists iff the candidate ever applied here, and
  // UNIQUE(job_id, candidate_id) makes it an indexed point-in-set fetch.
  const pairRows = await db
    .select({
      candidateId: applicationTable.candidateId,
      confirmationStatus: applicationTable.confirmationStatus,
    })
    .from(applicationTable)
    .where(
      and(
        eq(applicationTable.jobId, filter.excludeJobId),
        inArray(
          applicationTable.candidateId,
          rows.map((r) => r.id)
        )
      )
    )
  const pairByCandidate = new Map(
    pairRows.map((p) => [p.candidateId, p.confirmationStatus])
  )

  return rows.map((c) => ({
    ...c,
    linkedConfirmationStatus: pairByCandidate.get(c.id) ?? null,
  }))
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
