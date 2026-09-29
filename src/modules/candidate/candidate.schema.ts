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

