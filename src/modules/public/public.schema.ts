import z from "zod"

// Public (no-login) apply + confirm routes. The only identity here is the
// email the visitor submits, so every field caps to its smallest DB column:
// candidate.name varchar(150), candidate.phone varchar(20) NOT NULL (fills
// "" when omitted), application.applicant_phone varchar(32). Sharing the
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
  phone: optionalTrimmedText(20, "Phone"),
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
