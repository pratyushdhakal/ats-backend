import z from "zod"
import { JOB_STATUSES, WORK_TYPES } from "../../lib/job-options.js"

// Port of hireflow `features/jobs/schema.ts` (tRPC `jobs.createJob` /
// `jobs.updateJob` input). Kept identical so the existing Create/Edit Job
// dialogs can be reused against this backend without field renames.
// Status/workType values come from `lib/job-options.ts` (single source of
// truth shared with `db/schema.ts` pgEnums) — do not inline new literals.
const nullableText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} should be at most ${max} characters long`)
    .nullish()
    .transform((v) => v || null)

const nullablePositiveInt = (label: string) =>
  z
    .number()
    .int(`${label} must be a whole number`)
    .min(1, `${label} must be more than 0, or leave empty for unlimited`)
    .max(2147483647, `${label} exceeds database limit`)
    .nullish()
    .transform((v) => v ?? null)

export const createJobSchema = z.object({
  title: z
    .string("Job title is required")
    .trim()
    .min(2, "Job title should be atleast 2 characters long")
    .max(255, "Job title should be at most 255 characters long"),
  description: z
    .string("Job description is required")
    .trim()
    .min(10, "Job description should be atleast 10 characters long"),
  status: z.enum(JOB_STATUSES),
  workType: z.enum(WORK_TYPES),
  location: nullableText(255, "Location"),
  maxCapacity: nullablePositiveInt("Max capacity"),
})

export type CreateJobInput = z.infer<typeof createJobSchema>
export type CreateJobRawInput = z.input<typeof createJobSchema>

// Hireflow's `updateJob` takes `{ jobId } + createJobSchema` (full object,
// not partial) — the edit dialog always submits every field. Exposed as
// PUT for correct full-replace semantics.
export const updateJobSchema = createJobSchema

export type UpdateJobInput = z.infer<typeof updateJobSchema>

export const jobIdParamSchema = z.object({
  organizationId: z.uuid(),
  jobId: z.uuid(),
})

// Validates only the child-router segment. `sValidator("param")` inside the
// mounted `jobRoute` must not require `organizationId` (owned by the mount
// path in `app.ts` and already checked by `requireMembership`) — zod strips
// unknown keys, so this succeeds whether or not the parent param is merged
// into `c.req.param()`.
export const jobIdRouteParamSchema = jobIdParamSchema.pick({ jobId: true })

export const getJobsQuerySchema = z.object({
  status: z.enum(JOB_STATUSES).optional(),
  workType: z.enum(WORK_TYPES).optional(),
  q: z
    .string()
    .trim()
    .max(255, "Search query should be at most 255 characters long")
    .optional()
    .transform((v) => (v ? v : undefined)),
  // List filter: ?excludeCandidateId= returns only jobs NOT already linked to
  // that candidate (anti-join on application). Used by the Link Job picker so
  // already-linked jobs never reach the client. Mirrors
  // candidates?excludeJobId=.
  excludeCandidateId: z.uuid().optional(),
})

export type GetJobsQuery = z.infer<typeof getJobsQuerySchema>
