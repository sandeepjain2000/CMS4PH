CREATE TABLE "cms"."event_status_log" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"by_id" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cms"."stages" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"seq" integer NOT NULL,
	"name" text NOT NULL,
	"opens_at" timestamp with time zone NOT NULL,
	"deadline_at" timestamp with time zone NOT NULL,
	"team_submits" boolean DEFAULT true NOT NULL,
	"accepts_files" boolean DEFAULT true NOT NULL,
	"accepts_links" boolean DEFAULT true NOT NULL,
	"accepts_text" boolean DEFAULT true NOT NULL,
	"qa" boolean DEFAULT false NOT NULL,
	"go_no_go" boolean DEFAULT false NOT NULL,
	"sessions" text DEFAULT 'none' NOT NULL,
	"upload_names" text,
	"instructions" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stages_sessions_check" CHECK (sessions in ('none', 'live', 'recorded')),
	CONSTRAINT "stages_time_check" CHECK (deadline_at > opens_at)
);
--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "mode" text DEFAULT 'team' NOT NULL;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "capacity" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "team_min" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "team_max" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "judges_needed" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "starts_on" date;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "ends_on" date;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "self_registration" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "sponsor" text;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "rules" text;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "contact_name" text;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "contact_email" text;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "contact_phone" text;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "contact_hours" text;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "organiser_id" text;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms"."event_status_log" ADD CONSTRAINT "event_status_log_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."event_status_log" ADD CONSTRAINT "event_status_log_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."stages" ADD CONSTRAINT "stages_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_status_log_event_idx" ON "cms"."event_status_log" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "stages_event_seq_idx" ON "cms"."stages" USING btree ("event_id","seq");--> statement-breakpoint
ALTER TABLE "cms"."events" ADD CONSTRAINT "events_organiser_id_users_id_fk" FOREIGN KEY ("organiser_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD CONSTRAINT "events_mode_check" CHECK (mode in ('team', 'individual'));--> statement-breakpoint
ALTER TABLE "cms"."events" ADD CONSTRAINT "events_numbers_check" CHECK (capacity >= 1 and team_min >= 1 and team_max >= team_min and judges_needed >= 1);--> statement-breakpoint
ALTER TABLE "cms"."events" ADD CONSTRAINT "events_dates_check" CHECK (starts_on is null or ends_on is null or ends_on >= starts_on);