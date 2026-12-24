ALTER TABLE "cms"."users" ADD COLUMN IF NOT EXISTS "failed_sign_ins" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cms"."users" ADD COLUMN IF NOT EXISTS "locked_until" timestamp with time zone;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cms"."auth_tokens" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "cms"."users"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "token_hash" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "auth_tokens_kind_check" CHECK (kind in ('invite', 'reset')),
  CONSTRAINT "auth_tokens_hash_unique" UNIQUE ("token_hash")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auth_tokens_user_idx" ON "cms"."auth_tokens" ("user_id", "kind", "created_at");--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN IF NOT EXISTS "archived_by" text;--> statement-breakpoint
ALTER TABLE "cms"."stages" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms"."stages" ADD COLUMN IF NOT EXISTS "deleted_seq" integer;--> statement-breakpoint
ALTER TABLE "cms"."stages" ADD COLUMN IF NOT EXISTS "deleted_by" text;--> statement-breakpoint
ALTER TABLE "cms"."venues" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms"."venues" ADD COLUMN IF NOT EXISTS "deleted_by" text;--> statement-breakpoint
DROP INDEX IF EXISTS "cms"."stages_event_seq_idx";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "stages_event_seq_idx" ON "cms"."stages" ("event_id", "seq") WHERE "deleted_at" IS NULL;
