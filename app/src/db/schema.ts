/* Competition Management System: database schema.
   Everything lives in the "cms" Postgres schema so it can share one database with other systems
   (PlacementHub, Internsafar) without name clashes. Portable choices: text IDs, plain text status
   values with CHECK constraints, timestamptz. No vendor-specific types. */
import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, pgSchema, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

export const cms = pgSchema('cms');

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();

export const ROLES = ['organiser', 'participant', 'faculty', 'judge', 'sponsor', 'admin'] as const;
export type Role = (typeof ROLES)[number];
export const POST_STATUS = ['pending', 'approved', 'rejected'] as const;
export type PostStatus = (typeof POST_STATUS)[number];

const inList = (col: string, values: readonly string[]) => sql.raw(`${col} in (${values.map(v => `'${v}'`).join(', ')})`);

export const users = cms.table('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  role: text('role').$type<Role>().notNull(),
  // Demo sign-in name for the QA environment (judge, student, faculty, organizer, sponsor, superadmin)
  username: text('username').unique(),
  college: text('college'),
  org: text('org'),
  status: text('status').notNull().default('active'),
  // scrypt hash (see src/lib/password.ts). Null means the account cannot sign in with a password.
  passwordHash: text('password_hash'),
  // Raised on password change, reset or disable, which signs the user out on every device
  sessionVersion: integer('session_version').notNull().default(0),
  passwordChangedAt: ts('password_changed_at'),
  lastSignInAt: ts('last_sign_in_at'),
  // Faculty: an organiser or admin confirmed that this person belongs to users.college
  affiliationVerifiedAt: ts('affiliation_verified_at'),
  affiliationVerifiedBy: text('affiliation_verified_by'),
  createdAt: createdAt(),
}, t => [
  check('users_role_check', inList('role', ROLES)),
  check('users_status_check', inList('status', ['active', 'invited', 'disabled'])),
]);

// Lifecycle, in order. An event only moves forward (the wireframe's closure sequence, D09).
export const EVENT_STATUS = ['draft', 'live', 'participation_closed', 'evaluation_closed', 'disclosed'] as const;
export type EventStatus = (typeof EVENT_STATUS)[number];
export const EVENT_MODES = ['team', 'individual'] as const;
export type EventMode = (typeof EVENT_MODES)[number];
export const SESSION_KINDS = ['none', 'live', 'recorded'] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];

export const events = cms.table('events', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  status: text('status').$type<EventStatus>().notNull().default('draft'),
  description: text('description'),
  mode: text('mode').$type<EventMode>().notNull().default('team'),
  capacity: integer('capacity').notNull().default(100),
  teamMin: integer('team_min').notNull().default(1),
  teamMax: integer('team_max').notNull().default(1),
  judgesNeeded: integer('judges_needed').notNull().default(1),
  startsOn: date('starts_on', { mode: 'string' }),
  endsOn: date('ends_on', { mode: 'string' }),
  selfRegistration: boolean('self_registration').notNull().default(true),
  sponsor: text('sponsor'),
  rules: text('rules'),
  contactName: text('contact_name'),
  contactEmail: text('contact_email'),
  contactPhone: text('contact_phone'),
  contactHours: text('contact_hours'),
  organiserId: text('organiser_id').references(() => users.id),
  prizeEnabled: boolean('prize_enabled').notNull().default(false),
  prizeWinner: integer('prize_winner').notNull().default(0),
  prizeRunnerUp: integer('prize_runner_up').notNull().default(0),
  prizeFinalist: integer('prize_finalist').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: ts('updated_at'),
}, t => [
  check('events_status_check', inList('status', EVENT_STATUS)),
  check('events_mode_check', inList('mode', EVENT_MODES)),
  check('events_numbers_check', sql`capacity >= 1 and team_min >= 1 and team_max >= team_min and judges_needed >= 1`),
  check('events_dates_check', sql`starts_on is null or ends_on is null or ends_on >= starts_on`),
]);

// Every status change, with who did it and an optional note
export const eventStatusLog = cms.table('event_status_log', {
  id: text('id').primaryKey(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  fromStatus: text('from_status').$type<EventStatus>(),
  toStatus: text('to_status').$type<EventStatus>().notNull(),
  byId: text('by_id').references(() => users.id),
  note: text('note'),
  at: createdAt(),
}, t => [index('event_status_log_event_idx').on(t.eventId, t.at)]);

/* Stages (the wireframe's milestones) run in sequence. A 1 day grace period follows the deadline
   for stages where teams submit. */
export const stages = cms.table('stages', {
  id: text('id').primaryKey(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  seq: integer('seq').notNull(),
  name: text('name').notNull(),
  opensAt: ts('opens_at').notNull(),
  deadlineAt: ts('deadline_at').notNull(),
  teamSubmits: boolean('team_submits').notNull().default(true),
  acceptsFiles: boolean('accepts_files').notNull().default(true),
  acceptsLinks: boolean('accepts_links').notNull().default(true),
  acceptsText: boolean('accepts_text').notNull().default(true),
  qa: boolean('qa').notNull().default(false),
  goNoGo: boolean('go_no_go').notNull().default(false),
  sessions: text('sessions').$type<SessionKind>().notNull().default('none'),
  uploadNames: text('upload_names'),
  instructions: text('instructions'),
  createdAt: createdAt(),
}, t => [
  uniqueIndex('stages_event_seq_idx').on(t.eventId, t.seq),
  check('stages_sessions_check', inList('sessions', SESSION_KINDS)),
  check('stages_time_check', sql`deadline_at > opens_at`),
]);

// Who takes part in which event, and as what
export const eventMembers = cms.table('event_members', {
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: text('role').$type<Role>().notNull(),
}, t => [
  primaryKey({ columns: [t.eventId, t.userId, t.role] }),
  index('event_members_user_idx').on(t.userId),
  check('event_members_role_check', inList('role', ROLES)),
]);

/* ---------- Moderated discussion forum ----------
   Students, faculty and organisers only. Every question and reply from students and faculty
   is 'pending' until an organiser approves it. Organiser posts are approved on creation. */
export const forumQuestions = cms.table('forum_questions', {
  id: text('id').primaryKey(),
  eventId: text('event_id').references(() => events.id, { onDelete: 'set null' }),
  authorId: text('author_id').notNull().references(() => users.id),
  title: text('title').notNull(),
  body: text('body').notNull(),
  status: text('status').$type<PostStatus>().notNull().default('pending'),
  rejectReason: text('reject_reason'),
  decidedBy: text('decided_by').references(() => users.id),
  decidedAt: ts('decided_at'),
  createdAt: createdAt(),
  // Time of the question or its latest published reply, used to sort the list
  lastActivityAt: ts('last_activity_at').notNull().defaultNow(),
}, t => [
  index('forum_questions_status_idx').on(t.status, t.lastActivityAt),
  index('forum_questions_author_idx').on(t.authorId),
  check('forum_questions_status_check', inList('status', POST_STATUS)),
]);

export const forumReplies = cms.table('forum_replies', {
  id: text('id').primaryKey(),
  questionId: text('question_id').notNull().references(() => forumQuestions.id, { onDelete: 'cascade' }),
  authorId: text('author_id').notNull().references(() => users.id),
  body: text('body').notNull(),
  status: text('status').$type<PostStatus>().notNull().default('pending'),
  rejectReason: text('reject_reason'),
  decidedBy: text('decided_by').references(() => users.id),
  decidedAt: ts('decided_at'),
  createdAt: createdAt(),
}, t => [
  index('forum_replies_question_idx').on(t.questionId, t.createdAt),
  index('forum_replies_status_idx').on(t.status),
  check('forum_replies_status_check', inList('status', POST_STATUS)),
]);

// Who did what, for the organiser and admin
export const auditLog = cms.table('audit_log', {
  id: text('id').primaryKey(),
  at: createdAt(),
  actorId: text('actor_id').references(() => users.id),
  action: text('action').notNull(),
  object: text('object').notNull(),
  note: text('note'),
  eventId: text('event_id'),
}, t => [index('audit_log_at_idx').on(t.at)]);

// System-wide settings, changed by the super admin (and, for now, the organiser)
export const settings = cms.table('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  updatedBy: text('updated_by').references(() => users.id),
});

export const TEAM_STATUS = ['active', 'overdue', 'closed', 'eliminated'] as const;
export type TeamStatus = (typeof TEAM_STATUS)[number];
export const TOPIC_STATUS = ['pending', 'approved', 'change'] as const;
export type TopicStatus = (typeof TOPIC_STATUS)[number];
export const SUB_STATUS = ['draft', 'submitted'] as const;
export type SubStatus = (typeof SUB_STATUS)[number];
export const TICKET_STATUS = ['open', 'awaiting_team', 'awaiting_organiser', 'resolved', 'reopened'] as const;
export type TicketStatus = (typeof TICKET_STATUS)[number];
export const EVAL_STATUS = ['draft', 'submitted'] as const;
export type EvalStatus = (typeof EVAL_STATUS)[number];
export const PAYOUT_STATUS = ['none', 'requested', 'provided'] as const;
export type PayoutStatus = (typeof PAYOUT_STATUS)[number];

export const colleges = cms.table('colleges', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  shortName: text('short_name'),
  address: text('address'),
  city: text('city'),
  state: text('state'),
  pin: text('pin'),
  maps: text('maps'),
  guides: text('guides'),
  verifiedBy: text('verified_by').references(() => users.id),
  verifiedAt: ts('verified_at'),
});

export const teams = cms.table('teams', {
  id: text('id').primaryKey(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  leadId: text('lead_id').notNull().references(() => users.id),
  topic: text('topic'),
  topicStatus: text('topic_status').$type<TopicStatus>().notNull().default('pending'),
  topicNote: text('topic_note'),
  status: text('status').$type<TeamStatus>().notNull().default('active'),
  closedReason: text('closed_reason'),
  award: text('award'),
  createdAt: createdAt(),
}, t => [
  uniqueIndex('teams_event_name_idx').on(t.eventId, t.name),
  index('teams_event_idx').on(t.eventId),
  check('teams_status_check', inList('status', TEAM_STATUS)),
  check('teams_topic_check', inList('topic_status', TOPIC_STATUS)),
]);

export const teamMembers = cms.table('team_members', {
  teamId: text('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
}, t => [primaryKey({ columns: [t.teamId, t.userId] }), index('team_members_user_idx').on(t.userId)]);

export const submissions = cms.table('submissions', {
  id: text('id').primaryKey(),
  teamId: text('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  stageId: text('stage_id').notNull().references(() => stages.id, { onDelete: 'cascade' }),
  version: integer('version').notNull().default(1),
  status: text('status').$type<SubStatus>().notNull().default('draft'),
  summary: text('summary'),
  files: text('files'),
  links: text('links'),
  byId: text('by_id').references(() => users.id),
  at: createdAt(),
}, t => [
  uniqueIndex('submissions_team_stage_ver_idx').on(t.teamId, t.stageId, t.version),
  check('submissions_status_check', inList('status', SUB_STATUS)),
]);

export const qaTickets = cms.table('qa_tickets', {
  id: text('id').primaryKey(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  teamId: text('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  stageId: text('stage_id').notNull().references(() => stages.id, { onDelete: 'cascade' }),
  subject: text('subject').notNull(),
  status: text('status').$type<TicketStatus>().notNull().default('open'),
  createdAt: createdAt(),
}, t => [
  index('qa_tickets_event_idx').on(t.eventId),
  check('qa_tickets_status_check', inList('status', TICKET_STATUS)),
]);

export const qaMessages = cms.table('qa_messages', {
  id: text('id').primaryKey(),
  ticketId: text('ticket_id').notNull().references(() => qaTickets.id, { onDelete: 'cascade' }),
  byId: text('by_id').notNull().references(() => users.id),
  body: text('body').notNull(),
  at: createdAt(),
}, t => [index('qa_messages_ticket_idx').on(t.ticketId, t.at)]);

export const rubricCriteria = cms.table('rubric_criteria', {
  id: text('id').primaryKey(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  seq: integer('seq').notNull(),
  key: text('key').notNull(),
  label: text('label').notNull(),
}, t => [uniqueIndex('rubric_event_key_idx').on(t.eventId, t.key)]);

export const evaluations = cms.table('evaluations', {
  id: text('id').primaryKey(),
  teamId: text('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  stageId: text('stage_id').notNull().references(() => stages.id, { onDelete: 'cascade' }),
  judgeId: text('judge_id').notNull().references(() => users.id),
  organiserReview: boolean('organiser_review').notNull().default(false),
  scores: text('scores'),
  rec: text('rec'),
  internal: text('internal'),
  external: text('external'),
  status: text('status').$type<EvalStatus>().notNull().default('draft'),
  at: createdAt(),
}, t => [
  index('evaluations_stage_idx').on(t.stageId, t.teamId),
  check('evaluations_status_check', inList('status', EVAL_STATUS)),
]);

export const stageResults = cms.table('stage_results', {
  stageId: text('stage_id').notNull().references(() => stages.id, { onDelete: 'cascade' }),
  teamId: text('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  decision: text('decision').notNull(),
}, t => [primaryKey({ columns: [t.stageId, t.teamId] })]);

export const stagePublished = cms.table('stage_published', {
  stageId: text('stage_id').primaryKey().references(() => stages.id, { onDelete: 'cascade' }),
  at: ts('at').notNull().defaultNow(),
  byId: text('by_id').references(() => users.id),
});

export const judgeAssignments = cms.table('judge_assignments', {
  stageId: text('stage_id').notNull().references(() => stages.id, { onDelete: 'cascade' }),
  teamId: text('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  judgeId: text('judge_id').notNull().references(() => users.id),
}, t => [primaryKey({ columns: [t.stageId, t.teamId] })]);

export const finalsStarted = cms.table('finals_started', {
  stageId: text('stage_id').primaryKey().references(() => stages.id, { onDelete: 'cascade' }),
  at: ts('at').notNull().defaultNow(),
});

export const sessionWindows = cms.table('session_windows', {
  stageId: text('stage_id').primaryKey().references(() => stages.id, { onDelete: 'cascade' }),
  fromDate: date('from_date', { mode: 'string' }).notNull(),
  toDate: date('to_date', { mode: 'string' }).notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  lenMinutes: integer('len_minutes').notNull().default(60),
  bookingOpen: boolean('booking_open').notNull().default(false),
  skipWeekends: boolean('skip_weekends').notNull().default(false),
  openedAt: ts('opened_at'),
});

export const sessionSlots = cms.table('session_slots', {
  id: text('id').primaryKey(),
  stageId: text('stage_id').notNull().references(() => stages.id, { onDelete: 'cascade' }),
  startsAt: ts('starts_at').notNull(),
  endsAt: ts('ends_at').notNull(),
  judgeId: text('judge_id').references(() => users.id),
  teamId: text('team_id').references(() => teams.id),
  meetUrl: text('meet_url'),
  recordingUrl: text('recording_url'),
  graphEventId: text('graph_event_id'),
  // Set when the "session tomorrow" reminder email went out (daily cron), so it is sent once
  remindedAt: ts('reminded_at'),
}, t => [index('session_slots_stage_idx').on(t.stageId, t.startsAt)]);

export const messageThreads = cms.table('message_threads', {
  id: text('id').primaryKey(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id),
  subject: text('subject').notNull(),
  createdAt: createdAt(),
}, t => [index('message_threads_event_idx').on(t.eventId)]);

export const messagePosts = cms.table('message_posts', {
  id: text('id').primaryKey(),
  threadId: text('thread_id').notNull().references(() => messageThreads.id, { onDelete: 'cascade' }),
  byId: text('by_id').notNull().references(() => users.id),
  body: text('body').notNull(),
  at: createdAt(),
});

export const announcements = cms.table('announcements', {
  id: text('id').primaryKey(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  byId: text('by_id').references(() => users.id),
  at: createdAt(),
}, t => [index('announcements_event_idx').on(t.eventId, t.at)]);

export const venues = cms.table('venues', {
  id: text('id').primaryKey(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  address: text('address').notNull(),
  maps: text('maps'),
  byId: text('by_id').references(() => users.id),
  at: createdAt(),
});

export const payouts = cms.table('payouts', {
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  teamId: text('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  award: text('award').notNull(),
  amount: integer('amount').notNull().default(0),
  status: text('status').$type<PayoutStatus>().notNull().default('requested'),
  gpay: text('gpay'),
  holder: text('holder'),
  byId: text('by_id').references(() => users.id),
  requestedAt: ts('requested_at'),
  at: ts('at'),
}, t => [
  primaryKey({ columns: [t.eventId, t.teamId] }),
  check('payouts_status_check', inList('status', PAYOUT_STATUS)),
]);

export const surveys = cms.table('surveys', {
  id: text('id').primaryKey(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  body: text('body'),
  open: boolean('open').notNull().default(true),
});

export const surveyResponses = cms.table('survey_responses', {
  surveyId: text('survey_id').notNull().references(() => surveys.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  rating: integer('rating').notNull(),
  comment: text('comment'),
  at: createdAt(),
}, t => [primaryKey({ columns: [t.surveyId, t.userId] })]);

export const notifications = cms.table('notifications', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  eventId: text('event_id').references(() => events.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  body: text('body'),
  href: text('href'),
  read: boolean('read').notNull().default(false),
  at: createdAt(),
}, t => [index('notifications_user_idx').on(t.userId, t.at)]);

export type User = typeof users.$inferSelect;
export type Event = typeof events.$inferSelect;
export type Stage = typeof stages.$inferSelect;
export type ForumQuestion = typeof forumQuestions.$inferSelect;
export type ForumReply = typeof forumReplies.$inferSelect;
export type Team = typeof teams.$inferSelect;
export type Submission = typeof submissions.$inferSelect;
