import z from "zod"

// Port of hireflow `features/applications/schema.ts` createApplicationSchema
// (tRPC `applications.createApplication` input). Kept identical so the Link
// Candidate dialog can be reused against this backend without field renames.
// Status values mirror the `stage` pgEnum in `db/schema.ts` — keep them in
// sync (adding a stage needs a pgEnum migration).
export const APPLICATION_STATUSES = [
  "applied",
  "screening",
  "interview",
  "offer",
  "hired",
  "rejected",
] as const

// Optional free-text: trim, cap length, empty -> null (DB stores NULL,
// never whitespace-only). Mirrors job-schema nullableText pattern.
const optionalTrimmedText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} should be at most ${max} characters long`)
    .nullish()
    .transform((v) => v || null)

export const createApplicationSchema = z.object({
  jobId: z.uuid(),
  candidateId: z.uuid(),
  status: z.enum(APPLICATION_STATUSES).optional().default("applied"),
  notes: optionalTrimmedText(5000, "Notes"),
  resume: optionalTrimmedText(2048, "Resume"),
})

export type CreateApplicationInput = z.infer<typeof createApplicationSchema>

// List filters (all optional, combinable): ?status=, ?jobId=, ?candidateId=.
// ?confirmation= defaults to "confirmed" (the active pipeline). The UI's
// three buckets: "confirmed" (Active), "declined" (candidate removed via
// their emailed link), "expired" (pending public applies whose confirm link
// died — flipped by the sweeper; the bucket stays empty until it exists).
// Pending rows are never listed directly — they're not pipeline members
// until confirmed. Mirrors getJobsQuerySchema style.
export const getApplicationsQuerySchema = z.object({
  status: z.enum(APPLICATION_STATUSES).optional(),
  jobId: z.uuid().optional(),
  candidateId: z.uuid().optional(),
  confirmation: z.enum(["confirmed", "declined", "expired"]).default("confirmed"),
})

export type GetApplicationsQuery = z.infer<typeof getApplicationsQuerySchema>

export const applicationIdParamSchema = z.object({
  organizationId: z.uuid(),
  applicationId: z.uuid(),
})

// Validates only the child-router segment. `sValidator("param")` inside the
// mounted `applicationRoute` must not require `organizationId` (owned by the
// mount path in `app.ts` and already checked by `requireMembership`) — zod
// strips unknown keys, so this succeeds whether or not the parent param is
// merged into `c.req.param()`. Mirrors candidateIdRouteParamSchema.
export const applicationIdRouteParamSchema = applicationIdParamSchema.pick({
  applicationId: true,
})
