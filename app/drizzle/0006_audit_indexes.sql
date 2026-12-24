CREATE INDEX IF NOT EXISTS "audit_log_actor_idx" ON "cms"."audit_log" ("actor_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_event_idx" ON "cms"."audit_log" ("event_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_action_idx" ON "cms"."audit_log" ("action");
