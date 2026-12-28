ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "contact_name" text;--> statement-breakpoint
ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "disabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "disabled_by" text;--> statement-breakpoint
ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "disabled_reason" text;--> statement-breakpoint
ALTER TABLE "cms"."colleges" ADD COLUMN IF NOT EXISTS "replaced_by" text;--> statement-breakpoint
DROP INDEX IF EXISTS "cms"."colleges_name_lower_idx";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "colleges_name_active_idx" ON "cms"."colleges" (lower("name")) WHERE "disabled_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "colleges_email_active_idx" ON "cms"."colleges" (lower("contact_email")) WHERE "disabled_at" IS NULL AND "contact_email" IS NOT NULL;
