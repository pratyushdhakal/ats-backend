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
    .nullable()
    .optional(),
  maxCapacity: z
    .number()
    .int("Max capacity must be a whole number")
    .min(1, "Max capacity must be at least 1")
    .max(2147483647, "Max capacity exceeds database limit")
    .nullable()
    .optional(),
})

export type CreateJobInput = z.infer<typeof createJobSchema>

// Hireflow's `updateJob` takes `{ jobId } + createJobSchema` (full object,
// not partial) — the edit dialog always submits every field. Exposed as
// PUT for correct full-replace semantics.
export const updateJobSchema = createJobSchema

export type UpdateJobInput = z.infer<typeof updateJobSchema>

export const jobIdParamSchema = z.object({
  organizationId: z.uuid(),
  jobId: z.uuid(),
})
