import z from "zod"

// Single source of truth for candidate email normalization.
// All candidate writes must go through this schema (or normalizeCandidateEmail)
// so the raw `email` column stays normalized and the existing
// unique().on(email, organizationId) in db/schema.ts remains effective
// without a generated `email_normalized` column.
// NOTE: `z.email().trim().toLowerCase()` validates BEFORE trimming in
// zod v4, so "  Test@X.com  " is rejected. Pipe first, validate second.
export const candidateEmailSchema = z
  .email("Please enter a valid email address")
  .trim()
  .toLowerCase()
  .min(1, "Email is required")

// Admin-created candidate (POST /api/organizations/:organizationId/candidates).
// Email goes through candidateEmailSchema so the stored value stays
// normalized (lowercased/trimmed) and unique(email, organizationId) works.
// `source` is server-set to "admin" — not client-controlled.
export const createCandidateSchema = z.object({
  name: z
    .string("Candidate name is required")
    .trim()
    .min(2, "Candidate name should be atleast 2 characters long")
    .max(150, "Candidate name should be at most 150 characters long"),
  email: candidateEmailSchema,
  phone: z
    .string("Phone number is required")
    .trim()
    .min(3, "Please enter a valid phone number")
    .max(20, "Phone number should be at most 20 characters long")
    .regex(/^[+0-9()\-\s]+$/, "Please enter a valid phone number"),
})

export type CreateCandidateInput = z.infer<typeof createCandidateSchema>
export type CreateCandidateRawInput = z.input<typeof createCandidateSchema>

// Update candidate (PUT /api/organizations/:organizationId/candidates/:candidateId).
// Email is immutable — not accepted here, only name + phone reuse the same
// validation as create so the edit dialog stays consistent.
export const updateCandidateSchema = createCandidateSchema.omit({
  email: true,
})

export type UpdateCandidateInput = z.infer<typeof updateCandidateSchema>

export const candidateIdParamSchema = z.object({
  organizationId: z.uuid(),
  candidateId: z.uuid(),
})

// Validates only the child-router segment. `sValidator("param")` inside the
// mounted `candidateRoute` must not require `organizationId` (owned by the
// mount path in `app.ts` and already checked by `requireMembership`) — zod
// strips unknown keys, so this succeeds whether or not the parent param is
// merged into `c.req.param()`.
export const candidateIdRouteParamSchema = candidateIdParamSchema.pick({
  candidateId: true,
})

// List filter + sort + search: ?excludeJobId= returns only candidates NOT
// already linked to that job (anti-join on application). Used by the Link
// Candidate picker so already-linked candidates never reach the client.
// ?sort= + ?order= sort the list server-side (pipeline: name → email →
// phone → createdAt). Defaults to createdAt desc (added) + id desc, the
// pre-sort behavior. Fields/enum are append-only; the candidates table's
// sortable headers mirror CANDIDATE_SORT_FIELDS.
// ?q= is free-text search — matched case-insensitively against name +
// email + phone (same escapeLike pattern as the jobs ?q=).
export const CANDIDATE_SORT_FIELDS = [
  "name",
  "email",
  "phone",
  "createdAt",
] as const
export type CandidateSortField = (typeof CANDIDATE_SORT_FIELDS)[number]

export const CANDIDATE_SORT_ORDERS = ["asc", "desc"] as const
export type CandidateSortOrder = (typeof CANDIDATE_SORT_ORDERS)[number]

export const getCandidatesQuerySchema = z.object({
  excludeJobId: z.uuid().optional(),
  sort: z.enum(CANDIDATE_SORT_FIELDS).optional(),
  order: z.enum(CANDIDATE_SORT_ORDERS).optional(),
  // Trim + cap here so "" / whitespace-only arrives as undefined and the
  // service skips the LIKE clause entirely (mirrors getJobsQuerySchema.q).
  q: z
    .string()
    .trim()
    .max(255, "Search query should be at most 255 characters long")
    .optional()
    .transform((v) => (v ? v : undefined)),
})

export type GetCandidatesQuery = z.infer<typeof getCandidatesQuerySchema>
