ALTER TABLE "job" ADD COLUMN "public_slug" varchar(128);--> statement-breakpoint
ALTER TABLE "job" ADD COLUMN "is_public" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "job" ADD CONSTRAINT "job_public_slug_unique" UNIQUE("public_slug");