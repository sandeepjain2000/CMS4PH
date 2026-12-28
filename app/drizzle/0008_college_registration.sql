ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "contact_email" text;--> statement-breakpoint
ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "join_code" text;--> statement-breakpoint
ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "join_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "join_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "join_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "join_sent_by" text;--> statement-breakpoint
ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "list_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "list_sent_by" text;--> statement-breakpoint
UPDATE "cms"."colleges" SET "join_code" = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') WHERE "join_code" IS NULL;--> statement-breakpoint
UPDATE "cms"."colleges" SET "join_expires_at" = now() + interval '30 days' WHERE "join_expires_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "colleges_join_code_idx" ON "cms"."colleges" ("join_code");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "colleges_name_lower_idx" ON "cms"."colleges" (lower("name"));--> statement-breakpoint
ALTER TABLE "cms"."users" ADD COLUMN IF NOT EXISTS "self_registered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms"."users" DROP CONSTRAINT IF EXISTS "users_status_check";--> statement-breakpoint
ALTER TABLE "cms"."users" ADD CONSTRAINT "users_status_check" CHECK (status in ('active', 'invited', 'disabled', 'unverified'));--> statement-breakpoint
ALTER TABLE "cms"."auth_tokens" DROP CONSTRAINT IF EXISTS "auth_tokens_kind_check";--> statement-breakpoint
ALTER TABLE "cms"."auth_tokens" ADD CONSTRAINT "auth_tokens_kind_check" CHECK (kind in ('invite', 'reset', 'verify'));
