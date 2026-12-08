-- Safety net: 0020 backfilled every resume into `asset`, but a backend that
-- still wrote the mirror columns can have replaced a resume afterwards and
-- left `asset_id` on the previous (now deleted) file. Re-link those rows
-- before dropping the mirror columns, or the only pointer to the new upload
-- disappears with the drop.
--
-- A mismatch between `resume_key` and the linked asset's key always means the
-- mirror column is the newer write: the asset-aware code wrote both columns in
-- the same UPDATE, so it could never produce a mismatch. It is a no-op when
-- every row is already consistent.
INSERT INTO "asset" ("asset_key", "asset_filename", "resource_type", "delivery_type")
SELECT
  a."resume_key",
  min(a."resume_file_name"),
  'raw',
  'authenticated'
FROM "application" a
LEFT JOIN "asset" current_asset ON current_asset."id" = a."asset_id"
WHERE a."resume_key" IS NOT NULL
  AND (
    a."asset_id" IS NULL
    OR current_asset."asset_key" IS DISTINCT FROM a."resume_key"
  )
  AND NOT EXISTS (
    SELECT 1 FROM "asset" existing WHERE existing."asset_key" = a."resume_key"
  )
GROUP BY a."resume_key";--> statement-breakpoint
-- Point every application at the asset row that matches its latest resume.
UPDATE "application" a
SET "asset_id" = s."id"
FROM "asset" s
WHERE s."asset_key" = a."resume_key"
  AND (a."asset_id" IS NULL OR a."asset_id" IS DISTINCT FROM s."id");--> statement-breakpoint
ALTER TABLE "application" DROP COLUMN "resume_key";--> statement-breakpoint
ALTER TABLE "application" DROP COLUMN "resume_file_name";
