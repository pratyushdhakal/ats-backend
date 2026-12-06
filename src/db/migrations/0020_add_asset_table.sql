CREATE TABLE "asset" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"asset_key" text NOT NULL,
	"asset_bytes" integer,
	"asset_filename" varchar(255),
	"resource_type" text DEFAULT 'raw' NOT NULL,
	"delivery_type" text DEFAULT 'authenticated' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "application" ADD COLUMN "asset_id" uuid REFERENCES "asset"("id") ON DELETE set null;

-- Backfill: one asset per existing resume, then link each application to it.
INSERT INTO "asset" ("asset_key", "asset_filename", "resource_type", "delivery_type")
SELECT "resume_key", "resume_file_name", 'raw', 'authenticated'
FROM "application"
WHERE "resume_key" IS NOT NULL;

UPDATE "application" a
SET "asset_id" = s."id"
FROM "asset" s
WHERE s."asset_key" = a."resume_key" AND a."asset_id" IS NULL;