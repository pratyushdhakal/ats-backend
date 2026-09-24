import z from "zod"
import { JOB_STATUSES, WORK_TYPES } from "../../lib/job-options.js"

// Port of hireflow `features/jobs/schema.ts` (tRPC `jobs.createJob` /
// `jobs.updateJob` input). Kept identical so the existing Create/Edit Job
// dialogs can be reused against this backend without field renames.
// Status/workType values come from `lib/job-options.ts` (single source of
// truth shared with `db/schema.ts` pgEnums) — do not inline new literals.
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
  location: z
    .string()
    .trim()
    .max(255, "Location should be at most 255 characters long")
    .nullish()
    .transform((v) => (v === undefined || v === "" ? null : v))
    .pipe(
      z
        .string()
        .min(1)
        .max(255, "Location should be at most 255 characters long")
        .nullable()
    ),
  maxCapacity: z
    .number()
    .int("Max capacity must be a whole number")
    .min(1, "Max capacity must be more than 0, or leave empty for unlimited")
    .max(2147483647, "Max capacity exceeds database limit")
    .nullish()
    .transform((v) => v ?? null)
    .pipe(
      z
        .number()
        .int("Max capacity must be a whole number")
        .min(1, "Max capacity must be more than 0, or leave empty for unlimited")
        .max(2147483647, "Max capacity exceeds database limit")
        .nullable()
    ),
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
