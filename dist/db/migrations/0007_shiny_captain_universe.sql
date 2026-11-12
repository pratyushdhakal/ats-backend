CREATE TYPE "public"."confirmation_status" AS ENUM('pending', 'confirmed', 'declined', 'expired');--> statement-breakpoint
ALTER TABLE "application" DROP CONSTRAINT "application_job_id_candidate_id_pk";--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_id_pk" PRIMARY KEY("id");--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "applicant_name" varchar(255);--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "applicant_email" varchar(255);--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "applicant_phone" varchar(32);--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "source" "source" DEFAULT 'admin' NOT NULL;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "confirmation_status" "confirmation_status" DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
UPDATE "application" a SET "applicant_name" = c."name", "applicant_email" = c."email", "applicant_phone" = c."phone" FROM "candidate" c WHERE c."id" = a."candidate_id" AND a."applicant_email" IS NULL;--> statement-breakpoint
UPDATE "application" SET "source" = 'admin', "confirmation_status" = 'confirmed', "confirmed_at" = "created_at" WHERE "confirmation_status" = 'pending';--> statement-breakpoint
ALTER TABLE "application" ALTER COLUMN "applicant_name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "application" ALTER COLUMN "applicant_email" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "application_job_candidate_uq" ON "application" USING btree ("job_id","candidate_id");--> statement-breakpoint
CREATE INDEX "application_job_confirmation_idx" ON "application" USING btree ("job_id","confirmation_status");
