CREATE TABLE "application_token" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"purpose" varchar(16) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "candidate_session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "application_token" ADD CONSTRAINT "application_token_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_session" ADD CONSTRAINT "candidate_session_candidate_id_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "application_token_hash_uq" ON "application_token" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "application_token_app_idx" ON "application_token" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "application_token_expires_at_idx" ON "application_token" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_session_token_uq" ON "candidate_session" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "candidate_session_candidate_idx" ON "candidate_session" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "candidate_session_expires_at_idx" ON "candidate_session" USING btree ("expires_at");