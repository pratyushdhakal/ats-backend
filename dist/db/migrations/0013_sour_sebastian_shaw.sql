UPDATE "application"
SET "applicant_phone" = "candidate"."phone"
FROM "candidate"
WHERE "application"."candidate_id" = "candidate"."id"
  AND "application"."applicant_phone" IS NULL;--> statement-breakpoint
ALTER TABLE "application" ALTER COLUMN "applicant_phone" SET NOT NULL;
