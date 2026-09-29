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

