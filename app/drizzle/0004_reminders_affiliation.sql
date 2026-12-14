ALTER TABLE "cms"."session_slots" ADD COLUMN IF NOT EXISTS "reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms"."users" ADD COLUMN IF NOT EXISTS "affiliation_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms"."users" ADD COLUMN IF NOT EXISTS "affiliation_verified_by" text;
