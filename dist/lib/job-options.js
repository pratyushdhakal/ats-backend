// Single source of truth for job enums. Imported by `db/schema.ts`
// (pgEnum) and `modules/job/job.schema.ts` (zod) so validation and the
// database can never drift. HireFlow imports these same arrays instead of
// redefining them — keep values append-only; removing/renaming needs a
// pgEnum migration plus a coordinated frontend release (badge styles,
// labels, fallbacks).
export const JOB_STATUSES = ["draft", "active", "closed"];
export const WORK_TYPES = ["remote", "onsite", "hybrid"];
