import z from "zod"

// Public (no-login) apply + confirm routes. The only identity here is the
// email the visitor submits, so every field caps to its smallest DB column:
// candidate.name varchar(150), candidate.phone varchar(20) NOT NULL,
// application.applicant_phone varchar(32) NOT NULL. Sharing the
// email zod shape with auth.schema (trim/toLowerCase AFTER validation).
const email = z
  .email("Please enter a valid email address")
  .trim()
  .toLowerCase()
  .min(1, "Email is required")
  .max(254, "Email should be at most 254 characters long")

// Optional free-text: trim, cap length, empty -> null (DB stores NULL,
// never whitespace-only). Mirrors application-schema optionalTrimmedText.
const optionalTrimmedText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} should be at most ${max} characters long`)
    .nullish()
    .transform((v) => v || null)

export const publicApplySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(150, "Name should be at most 150 characters long"),
  email,
  phone: z
    .string("Phone number is required")
    .trim()
    .min(3, "Please enter a valid phone number")
    .max(20, "Phone should be at most 20 characters long")
    .regex(/^[+0-9()\-\s]+$/, "Please enter a valid phone number"),
  // https:// only, checked at write time — the application stores a URL.
  resume: optionalTrimmedText(2048, "Resume").refine(
    (v) => v === null || v.startsWith("https://"),
    "Resume link must start with https://"
  ),
  notes: optionalTrimmedText(5000, "Notes"),
})

export type PublicApplyInput = z.infer<typeof publicApplySchema>

// Validates only the route-local segment (mirrors applicationIdRouteParamSchema):
// zod strips unknown keys, so this succeeds whether or not a parent param is
// merged into `c.req.param()`.
export const publicSlugParamSchema = z.object({
  slug: z.string().trim().min(1).max(128),
})

// Raw token as it arrived from the emailed link: base64url of 32 random
// bytes is exactly 43 chars; the range leaves headroom for future token
// sizes while rejecting arbitrary junk early (400 instead of 410).
export const publicConfirmSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{40,90}$/, "Invalid or malformed token"),
})

// Decline links carry the same token shape; separate schema so the two
// endpoints can evolve independently without touching each other's contract.
export const publicDeclineSchema = publicConfirmSchema

// View/edit links (admin-linked applications) carry the same token shape.
// POSTed to /candidate-sessions to exchange the emailed token for a
// session cookie; the token itself is never a URL/query parameter.
export const publicCandidateSessionSchema = publicConfirmSchema

// ---------------------------------------------------------------
// POST /jobs/:slug/apply/resend — "didn't get the link? send it again."
// Body is only the email; each mint produces a FRESH single-use link
// (raw tokens are never stored), so this endpoint exists even when the
// old confirm link is still technically live.
// ---------------------------------------------------------------
export const publicApplyResendSchema = z.object({
  email,
})

// ---------------------------------------------------------------
// Candidate edits to their own (admin-linked) application. Field rules
// mirror publicApplySchema, but every field is OPTIONAL here: undefined
// = "leave untouched", null/"" = "clear the value". Unlike
// optionalTrimmedText (which maps undefined -> null for create payloads),
// this must preserve the undefined/null distinction so a partial save
// doesn't wipe untouched fields.
// ---------------------------------------------------------------
const optionalEditedText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} should be at most ${max} characters long`)
    .nullish()
    .transform((v) => (v === undefined ? undefined : v || null))

export const candidateApplicationUpdateSchema = z
  .object({
    name: z
      .string("Name is required")
      .trim()
      .min(1, "Name is required")
      .max(150, "Name should be at most 150 characters long")
      .optional(),
    phone: z
      .string("Phone number is required")
      .trim()
      .min(3, "Please enter a valid phone number")
      .max(20, "Phone should be at most 20 characters long")
      .regex(/^[+0-9()\-\s]+$/, "Please enter a valid phone number")
      .optional(),
    resume: optionalEditedText(2048, "Resume"),
    notes: optionalEditedText(5000, "Notes"),
  })
  .refine(
    (v) =>
      v.name !== undefined ||
      v.phone !== undefined ||
      v.resume !== undefined ||
      v.notes !== undefined,
    "Nothing to update"
  )

export type CandidateApplicationUpdateInput = z.infer<
  typeof candidateApplicationUpdateSchema
>
