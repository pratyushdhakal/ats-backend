ALTER TABLE "user" ADD COLUMN "avatar_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_avatar_asset_id_asset_id_fk" FOREIGN KEY ("avatar_asset_id") REFERENCES "public"."asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Backfill avatars stored as a public Cloudinary URL by the first iteration of
-- this feature. The public_id is everything from "hireflow/" onward; the URL
-- shape is the only legacy format, so the WHERE clause keeps this a no-op for
-- every other image value (e.g. a future OAuth picture).
INSERT INTO "asset" ("asset_key", "resource_type", "delivery_type")
SELECT DISTINCT ON (substring("image" from 'hireflow/.*$'))
  substring("image" from 'hireflow/.*$'),
  'image',
  'upload'
FROM "user"
WHERE "image" LIKE 'https://res.cloudinary.com/%/upload/%hireflow/users/%/avatars/%';--> statement-breakpoint
UPDATE "user" AS u
SET "avatar_asset_id" = a."id"
FROM "asset" AS a
WHERE u."image" LIKE 'https://res.cloudinary.com/%/upload/%hireflow/users/%/avatars/%'
  AND a."asset_key" = substring(u."image" from 'hireflow/.*$');--> statement-breakpoint
-- The asset row is now the source of truth; leave no URL behind that could
-- disagree with it.
UPDATE "user"
SET "image" = NULL
WHERE "image" LIKE 'https://res.cloudinary.com/%/upload/%hireflow/users/%/avatars/%';
