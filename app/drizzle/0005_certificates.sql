CREATE SEQUENCE IF NOT EXISTS "cms"."participant_code_seq" START WITH 1 INCREMENT BY 1;--> statement-breakpoint
ALTER TABLE "cms"."users" ADD COLUMN IF NOT EXISTS "participant_code" text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_participant_code_key" ON "cms"."users" ("participant_code");--> statement-breakpoint
CREATE OR REPLACE FUNCTION "cms"."assign_participant_code"() RETURNS trigger AS $fn$
BEGIN
  IF NEW.role = 'participant' AND NEW.participant_code IS NULL THEN
    NEW.participant_code := 'PH' || lpad(nextval('cms.participant_code_seq')::text, 5, '0');
  END IF;
  RETURN NEW;
END
$fn$ LANGUAGE plpgsql;--> statement-breakpoint
DROP TRIGGER IF EXISTS "users_participant_code" ON "cms"."users";--> statement-breakpoint
CREATE TRIGGER "users_participant_code" BEFORE INSERT OR UPDATE OF role ON "cms"."users" FOR EACH ROW EXECUTE FUNCTION "cms"."assign_participant_code"();--> statement-breakpoint
DO $do$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM cms.users WHERE role = 'participant' AND participant_code IS NULL ORDER BY created_at, id LOOP
    UPDATE cms.users SET participant_code = 'PH' || lpad(nextval('cms.participant_code_seq')::text, 5, '0') WHERE id = r.id;
  END LOOP;
END
$do$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cms"."certificates" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL REFERENCES "cms"."events"("id") ON DELETE CASCADE,
	"user_id" text NOT NULL REFERENCES "cms"."users"("id"),
	"file_key" text NOT NULL,
	"thumb_key" text,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"uploaded_by" text,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "certificates_event_user_key" ON "cms"."certificates" ("event_id", "user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "certificates_user_idx" ON "cms"."certificates" ("user_id");
