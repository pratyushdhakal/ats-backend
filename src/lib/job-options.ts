// Single source of truth for job enums. Imported by `db/schema.ts`
// (pgEnum) and `modules/job/job.schema.ts` (zod) so validation and the
// database can never drift. HireFlow imports these same arrays instead of
// redefining them — keep values append-only; removing/renaming needs a
// pgEnum migration plus a coordinated frontend release (badge styles,
// labels, fallbacks).
export const JOB_STATUSES = ["draft", "active", "closed"] as const
export type JobStatus = (typeof JOB_STATUSES)[number]

export const WORK_TYPES = ["remote", "onsite", "hybrid"] as const
export type WorkType = (typeof WORK_TYPES)[number]
