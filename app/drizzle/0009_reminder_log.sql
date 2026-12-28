CREATE TABLE IF NOT EXISTS "cms"."session_reminder_log" (
  "slot_id" text NOT NULL REFERENCES "cms"."session_slots"("id") ON DELETE CASCADE,
  "offset_minutes" integer NOT NULL,
  "audience" text NOT NULL,
  "sent_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "session_reminder_log_pk" PRIMARY KEY ("slot_id", "offset_minutes", "audience")
);--> statement-breakpoint
INSERT INTO "cms"."session_reminder_log" ("slot_id", "offset_minutes", "audience")
  SELECT "id", 1440, 'judge' FROM "cms"."session_slots" WHERE "reminded_at" IS NOT NULL AND "judge_id" IS NOT NULL
  ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "cms"."session_reminder_log" ("slot_id", "offset_minutes", "audience")
  SELECT "id", 1440, 'team:' || "team_id" FROM "cms"."session_slots" WHERE "reminded_at" IS NOT NULL AND "team_id" IS NOT NULL
  ON CONFLICT DO NOTHING;
