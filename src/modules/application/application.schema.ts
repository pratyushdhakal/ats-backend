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

// Display-only upload name. Keep only the final path component so a spoofed
// "C:\\fakepath\\cv.pdf" can't leak a path into headers or the UI.
const optionalFileName = z
  .string()
  .trim()
  .max(255, "Resume file name should be at most 255 characters long")
  .nullish()
  .transform((v) => v?.split(/[\\/]/).pop()?.trim() || null)

export const createApplicationSchema = z.object({
  jobId: z.uuid(),
  candidateId: z.uuid(),
  status: z.enum(APPLICATION_STATUSES).optional().default("applied"),
  notes: optionalTrimmedText(5000, "Notes"),
  // Cloudinary public_id returned by a signed direct upload. The route checks
  // the `hireflow/<orgId>/resumes/` prefix before it reaches the service.
  resumeKey: optionalTrimmedText(512, "Resume key"),
  // Original upload filename, used for the download header and edit chip.
  resumeFileName: optionalFileName,
})

export type CreateApplicationInput = z.infer<typeof createApplicationSchema>

// List filters (all optional, combinable): ?status=, ?jobId=, ?candidateId=.
// ?confirmation= defaults to "confirmed" (the active pipeline). The UI's
// four buckets: "confirmed" (Active), "pending" (shown as "Unconfirmed" —
// public applies whose emailed confirm link hasn't been clicked yet; they
// join the pipeline only once confirmed), "declined" (candidate removed via
// their emailed link), "expired" (pending public applies whose confirm link
// died — flipped by the sweeper; the bucket stays empty until it exists).
// Pending is opt-in only: it never shows in the default Active view, since
// those rows aren't pipeline members until confirmed. Values mirror
// confirmationStatusEnum in db/schema.ts. Mirrors getJobsQuerySchema style.
export const getApplicationsQuerySchema = z.object({
  status: z.enum(APPLICATION_STATUSES).optional(),
  jobId: z.uuid().optional(),
  candidateId: z.uuid().optional(),
  // "all" opts out of the bucket filter entirely (every confirmation
  // status in one response, rows carrying their own
  // confirmationStatus). Only the candidate detail page asks for it;
  // the default stays "confirmed" so pipeline callers are unchanged.
  confirmation: z
    .enum(["pending", "confirmed", "declined", "expired", "all"])
    .default("confirmed"),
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
