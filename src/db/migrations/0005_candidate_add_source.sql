CREATE TYPE "public"."source" AS ENUM('admin', 'application', 'import');--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "source" "source" DEFAULT 'admin' NOT NULL;