CREATE SCHEMA IF NOT EXISTS "cms";
--> statement-breakpoint
CREATE TABLE "cms"."audit_log" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"object" text NOT NULL,
	"note" text,
	"event_id" text
);
--> statement-breakpoint
CREATE TABLE "cms"."event_members" (
	"event_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "event_members_event_id_user_id_role_pk" PRIMARY KEY("event_id","user_id","role"),
	CONSTRAINT "event_members_role_check" CHECK (role in ('organiser', 'participant', 'faculty', 'judge', 'sponsor', 'admin'))
);
--> statement-breakpoint
CREATE TABLE "cms"."events" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_status_check" CHECK (status in ('draft', 'live', 'participation_closed', 'evaluation_closed', 'disclosed'))
);
--> statement-breakpoint
CREATE TABLE "cms"."forum_questions" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text,
	"author_id" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reject_reason" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "forum_questions_status_check" CHECK (status in ('pending', 'approved', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE "cms"."forum_replies" (
	"id" text PRIMARY KEY NOT NULL,
	"question_id" text NOT NULL,
	"author_id" text NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reject_reason" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "forum_replies_status_check" CHECK (status in ('pending', 'approved', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE "cms"."users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"username" text,
	"college" text,
	"org" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_username_unique" UNIQUE("username"),
	CONSTRAINT "users_role_check" CHECK (role in ('organiser', 'participant', 'faculty', 'judge', 'sponsor', 'admin')),
	CONSTRAINT "users_status_check" CHECK (status in ('active', 'invited', 'disabled'))
);
--> statement-breakpoint
ALTER TABLE "cms"."audit_log" ADD CONSTRAINT "audit_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."event_members" ADD CONSTRAINT "event_members_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."event_members" ADD CONSTRAINT "event_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "cms"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."forum_questions" ADD CONSTRAINT "forum_questions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "cms"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."forum_questions" ADD CONSTRAINT "forum_questions_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."forum_questions" ADD CONSTRAINT "forum_questions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."forum_replies" ADD CONSTRAINT "forum_replies_question_id_forum_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "cms"."forum_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."forum_replies" ADD CONSTRAINT "forum_replies_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms"."forum_replies" ADD CONSTRAINT "forum_replies_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "cms"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_at_idx" ON "cms"."audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "event_members_user_idx" ON "cms"."event_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "forum_questions_status_idx" ON "cms"."forum_questions" USING btree ("status","last_activity_at");--> statement-breakpoint
CREATE INDEX "forum_questions_author_idx" ON "cms"."forum_questions" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "forum_replies_question_idx" ON "cms"."forum_replies" USING btree ("question_id","created_at");--> statement-breakpoint
CREATE INDEX "forum_replies_status_idx" ON "cms"."forum_replies" USING btree ("status");