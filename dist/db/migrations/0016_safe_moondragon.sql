-- Make the job's public slug mandatory.
--
-- Every job is created with one (job.service.ts derives it from the
-- title + id and never rotates it) and the public job page is addressed
-- by it — /jobs/:slug. A job without one is unreachable there, which is
-- exactly the link a candidate needs when an expired application has to
-- be re-applied. So the column becomes NOT NULL and the invariant moves
-- from "the code happens to set it" to "the schema guarantees it".
--
-- The backfill runs first so the constraint can never fail on a stray
-- row (a hand-inserted job, or a row created before the slug existed).
-- It mirrors job.service.ts's slugify() for ASCII titles — the only kind
-- real data has; a title with accents would slug slightly differently
-- here, which still yields a valid, unique slug.
UPDATE "job"
SET "public_slug" = COALESCE(
  NULLIF(
    LEFT(
      TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(TRIM("title")), '[^a-z0-9]+', '-', 'g')),
      60
    ),
    ''
  ),
  'job'
) || '-' || SUBSTRING(CAST("id" AS text) FROM 1 FOR 8)
WHERE "public_slug" IS NULL;
--> statement-breakpoint
ALTER TABLE "job" ALTER COLUMN "public_slug" SET NOT NULL;
