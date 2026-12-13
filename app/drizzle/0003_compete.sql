ALTER TABLE "cms"."events" ADD COLUMN "prize_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "prize_winner" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "prize_runner_up" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cms"."events" ADD COLUMN "prize_finalist" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE TABLE "cms"."colleges" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"short_name" text,
	"address" text,
	"city" text,
	"state" text,
	"pin" text,
	"maps" text,
	"guides" text,
	"verified_by" text,
	"verified_at" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE "cms"."teams" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"name" text NOT NULL,
	"lead_id" text NOT NULL,
	"topic" text,
	"topic_status" text DEFAULT 'pending' NOT NULL,
	"topic_note" text,
	"status" text DEFAULT 'active' NOT NULL,
	"closed_reason" text,
	"award" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "teams_status_check" CHECK (status in ('active', 'overdue', 'closed', 'eliminated')),
	CONSTRAINT "teams_topic_check" CHECK (topic_status in ('pending', 'approved', 'change'))
);--> statement-breakpoint
CREATE TABLE "cms"."team_members" (
	"team_id" text NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "team_members_team_id_user_id_pk" PRIMARY KEY("team_id","user_id")
);--> statement-breakpoint
CREATE TABLE "cms"."submissions" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"stage_id" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"summary" text,
	"files" text,
	"links" text,
	"by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "submissions_status_check" CHECK (status in ('draft', 'submitted'))
);--> statement-breakpoint
CREATE TABLE "cms"."qa_tickets" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"team_id" text NOT NULL,
	"stage_id" text NOT NULL,
	"subject" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qa_tickets_status_check" CHECK (status in ('open', 'awaiting_team', 'awaiting_organiser', 'resolved', 'reopened'))
);--> statement-breakpoint
CREATE TABLE "cms"."qa_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"ticket_id" text NOT NULL,
	"by_id" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "cms"."rubric_criteria" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"seq" integer NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL
);--> statement-breakpoint
CREATE TABLE "cms"."evaluations" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"stage_id" text NOT NULL,
	"judge_id" text NOT NULL,
	"organiser_review" boolean DEFAULT false NOT NULL,
	"scores" text,
	"rec" text,
	"internal" text,
	"external" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evaluations_status_check" CHECK (status in ('draft', 'submitted'))
);--> statement-breakpoint
CREATE TABLE "cms"."stage_results" (
	"stage_id" text NOT NULL,
	"team_id" text NOT NULL,
	"decision" text NOT NULL,
	CONSTRAINT "stage_results_stage_id_team_id_pk" PRIMARY KEY("stage_id","team_id")
);--> statement-breakpoint
CREATE TABLE "cms"."stage_published" (
	"stage_id" text PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"by_id" text
);--> statement-breakpoint
CREATE TABLE "cms"."judge_assignments" (
	"stage_id" text NOT NULL,
	"team_id" text NOT NULL,
	"judge_id" text NOT NULL,
	CONSTRAINT "judge_assignments_stage_id_team_id_pk" PRIMARY KEY("stage_id","team_id")
);--> statement-breakpoint
CREATE TABLE "cms"."finals_started" (
	"stage_id" text PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "cms"."session_windows" (
	"stage_id" text PRIMARY KEY NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"start_time" text NOT NULL,
	"end_time" text NOT NULL,
	"len_minutes" integer DEFAULT 60 NOT NULL,
	"booking_open" boolean DEFAULT false NOT NULL,
	"skip_weekends" boolean DEFAULT false NOT NULL,
	"opened_at" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE "cms"."session_slots" (
	"id" text PRIMARY KEY NOT NULL,
	"stage_id" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"judge_id" text,
	"team_id" text,
	"meet_url" text,
	"recording_url" text,
	"graph_event_id" text
);--> statement-breakpoint
CREATE TABLE "cms"."message_threads" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"user_id" text NOT NULL,
	"subject" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "cms"."message_posts" (
	"id" text PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"by_id" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "cms"."announcements" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "cms"."venues" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"label" text NOT NULL,
	"address" text NOT NULL,
	"maps" text,
	"by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "cms"."payouts" (
	"event_id" text NOT NULL,
	"team_id" text NOT NULL,
	"award" text NOT NULL,
	"amount" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"gpay" text,
	"holder" text,
	"by_id" text,
	"requested_at" timestamp with time zone,
	"at" timestamp with time zone,
	CONSTRAINT "payouts_event_id_team_id_pk" PRIMARY KEY("event_id","team_id"),
	CONSTRAINT "payouts_status_check" CHECK (status in ('none', 'requested', 'provided'))
);--> statement-breakpoint
CREATE TABLE "cms"."surveys" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"open" boolean DEFAULT true NOT NULL
);--> statement-breakpoint
CREATE TABLE "cms"."survey_responses" (
	"survey_id" text NOT NULL,
	"user_id" text NOT NULL,
	"rating" integer NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "survey_responses_survey_id_user_id_pk" PRIMARY KEY("survey_id","user_id")
);--> statement-breakpoint
CREATE TABLE "cms"."notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"event_id" text,
	"title" text NOT NULL,
	"body" text,
	"href" text,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "cms"."colleges" ADD CONSTRAINT "colleges_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."teams" ADD CONSTRAINT "teams_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."teams" ADD CONSTRAINT "teams_lead_id_users_id_fk" FOREIGN KEY ("lead_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."team_members" ADD CONSTRAINT "team_members_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "cms"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."team_members" ADD CONSTRAINT "team_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "cms"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."submissions" ADD CONSTRAINT "submissions_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "cms"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."submissions" ADD CONSTRAINT "submissions_stage_id_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "cms"."stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."submissions" ADD CONSTRAINT "submissions_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."qa_tickets" ADD CONSTRAINT "qa_tickets_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."qa_tickets" ADD CONSTRAINT "qa_tickets_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "cms"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."qa_tickets" ADD CONSTRAINT "qa_tickets_stage_id_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "cms"."stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."qa_messages" ADD CONSTRAINT "qa_messages_ticket_id_qa_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "cms"."qa_tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."qa_messages" ADD CONSTRAINT "qa_messages_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."rubric_criteria" ADD CONSTRAINT "rubric_criteria_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."evaluations" ADD CONSTRAINT "evaluations_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "cms"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."evaluations" ADD CONSTRAINT "evaluations_stage_id_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "cms"."stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."evaluations" ADD CONSTRAINT "evaluations_judge_id_users_id_fk" FOREIGN KEY ("judge_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."stage_results" ADD CONSTRAINT "stage_results_stage_id_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "cms"."stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."stage_results" ADD CONSTRAINT "stage_results_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "cms"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."stage_published" ADD CONSTRAINT "stage_published_stage_id_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "cms"."stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."stage_published" ADD CONSTRAINT "stage_published_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."judge_assignments" ADD CONSTRAINT "judge_assignments_stage_id_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "cms"."stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."judge_assignments" ADD CONSTRAINT "judge_assignments_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "cms"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."judge_assignments" ADD CONSTRAINT "judge_assignments_judge_id_users_id_fk" FOREIGN KEY ("judge_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."finals_started" ADD CONSTRAINT "finals_started_stage_id_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "cms"."stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."session_windows" ADD CONSTRAINT "session_windows_stage_id_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "cms"."stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."session_slots" ADD CONSTRAINT "session_slots_stage_id_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "cms"."stages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."session_slots" ADD CONSTRAINT "session_slots_judge_id_users_id_fk" FOREIGN KEY ("judge_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."session_slots" ADD CONSTRAINT "session_slots_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "cms"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."message_threads" ADD CONSTRAINT "message_threads_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."message_threads" ADD CONSTRAINT "message_threads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."message_posts" ADD CONSTRAINT "message_posts_thread_id_message_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "cms"."message_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."message_posts" ADD CONSTRAINT "message_posts_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."announcements" ADD CONSTRAINT "announcements_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."announcements" ADD CONSTRAINT "announcements_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."venues" ADD CONSTRAINT "venues_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."venues" ADD CONSTRAINT "venues_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."payouts" ADD CONSTRAINT "payouts_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."payouts" ADD CONSTRAINT "payouts_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "cms"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."payouts" ADD CONSTRAINT "payouts_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."surveys" ADD CONSTRAINT "surveys_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."survey_responses" ADD CONSTRAINT "survey_responses_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "cms"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."survey_responses" ADD CONSTRAINT "survey_responses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "cms"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "cms"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."notifications" ADD CONSTRAINT "notifications_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "teams_event_name_idx" ON "cms"."teams" USING btree ("event_id","name");--> statement-breakpoint
CREATE INDEX "teams_event_idx" ON "cms"."teams" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "team_members_user_idx" ON "cms"."team_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "submissions_team_stage_ver_idx" ON "cms"."submissions" USING btree ("team_id","stage_id","version");--> statement-breakpoint
CREATE INDEX "qa_tickets_event_idx" ON "cms"."qa_tickets" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "qa_messages_ticket_idx" ON "cms"."qa_messages" USING btree ("ticket_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "rubric_event_key_idx" ON "cms"."rubric_criteria" USING btree ("event_id","key");--> statement-breakpoint
CREATE INDEX "evaluations_stage_idx" ON "cms"."evaluations" USING btree ("stage_id","team_id");--> statement-breakpoint
CREATE INDEX "session_slots_stage_idx" ON "cms"."session_slots" USING btree ("stage_id","starts_at");--> statement-breakpoint
CREATE INDEX "message_threads_event_idx" ON "cms"."message_threads" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "announcements_event_idx" ON "cms"."announcements" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "cms"."notifications" USING btree ("user_id","created_at");
