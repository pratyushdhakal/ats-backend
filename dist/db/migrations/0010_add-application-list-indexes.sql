CREATE INDEX "application_candidate_idx" ON "application" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "application_status_idx" ON "application" USING btree ("status");--> statement-breakpoint
CREATE INDEX "application_created_at_idx" ON "application" USING btree ("created_at");