/* Demo data for the QA environment, matching the wireframe's people and events.
   Safe to run repeatedly: existing rows are left as they are. */
import { config } from 'dotenv';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { sql } from 'drizzle-orm';
import * as s from '../src/db/schema';
import { DEMO_ACCOUNTS } from '../src/lib/demo-accounts';
import { hashPassword } from '../src/lib/password';

config({ path: '.env.local' });

const at = (x: string) => new Date(x.replace(' ', 'T') + ':00+05:30');

// Users are the demo accounts; passwords are hashed here and never stored in plain text
async function demoUsers(): Promise<(typeof s.users.$inferInsert)[]> {
  return Promise.all(DEMO_ACCOUNTS.map(async a => ({
    id: a.id, name: a.name, email: a.email, role: a.role, username: a.username, college: a.college ?? null, org: a.org ?? null,
    passwordHash: await hashPassword(a.password),
  })));
}

// The wireframe's five events (e5 is still a draft)
const CONTACT = { contactName: 'Kavita Menon', contactEmail: 'kavita.menon@westbridge.edu', contactPhone: '', contactHours: 'Mon to Fri, 10:00 to 17:00 IST' };
const EVENTS: (typeof s.events.$inferInsert)[] = ([
  { id: 'e1', name: 'Business Plan Competition 2026', status: 'live', mode: 'team', capacity: 300, teamMin: 2, teamMax: 4, judgesNeeded: 3, startsOn: '2026-11-01', endsOn: '2026-12-28', sponsor: 'Northwind Capital', selfRegistration: true,
    description: 'Four-stage business plan competition with a Go / No-Go after the business plan brief and Q&A during the presentation and evaluator Q&A stages.',
    rules: 'Teams of 2 to 4 students. A student can be in one team per event.\nThe team lead submits for the team. Up to 3 versions per stage; the latest is judged.\nA 1 day grace period follows each deadline.', ...CONTACT },
  { id: 'e2', name: 'AI for Civic Problems Challenge', status: 'live', mode: 'individual', capacity: 10000, teamMin: 1, teamMax: 1, judgesNeeded: 2, startsOn: '2026-11-25', endsOn: '2026-12-20', sponsor: 'PlacementHub', selfRegistration: true,
    description: 'Open challenge on traffic, transport, water and pollution. Share a ChatGPT problem-solving discussion link and a short summary. No presentation deck.', ...CONTACT },
  { id: 'e3', name: 'Green Campus Ideathon', status: 'participation_closed', mode: 'team', capacity: 60, teamMin: 2, teamMax: 3, judgesNeeded: 2, startsOn: '2026-10-05', endsOn: '2026-12-14', sponsor: 'Verdant Energy', selfRegistration: true,
    description: 'Sustainability ideas for campus operations.', ...CONTACT },
  { id: 'e4', name: 'Smart Mobility Hackathon', status: 'disclosed', mode: 'team', capacity: 40, teamMin: 3, teamMax: 5, judgesNeeded: 2, startsOn: '2026-09-01', endsOn: '2026-11-30', sponsor: 'Metro Labs', selfRegistration: true,
    description: 'Completed hackathon on urban mobility.', ...CONTACT },
  { id: 'e5', name: 'Women in Tech Case Study', status: 'draft', mode: 'team', capacity: 120, teamMin: 2, teamMax: 4, judgesNeeded: 1, startsOn: null, endsOn: null, sponsor: null, selfRegistration: true,
    description: 'Case study competition. Draft.', ...CONTACT },
] as (typeof s.events.$inferInsert)[]).map(e => ({ organiserId: 'u-kavita', ...e }));

const ST = (id: string, eventId: string, seq: number, name: string, opens: string, deadline: string, o: Partial<typeof s.stages.$inferInsert> = {}): typeof s.stages.$inferInsert =>
  ({ id, eventId, seq, name, opensAt: at(opens), deadlineAt: at(deadline), ...o });
const STAGES = [
  ST('e1m1', 'e1', 1, 'Business plan brief', '2026-11-01 09:00', '2026-11-30 18:00', { goNoGo: true, instructions: 'Upload a 4 to 6 page business plan brief (PDF or Word) and any supporting data.' }),
  ST('e1m2', 'e1', 2, 'Presentation deck & supporting files', '2026-12-01 09:00', '2026-12-12 18:00', { qa: true, uploadNames: 'Pitch deck, Financial model, Supporting documents', instructions: 'Upload the final deck (PowerPoint or PDF) and supporting spreadsheets. Add links to demos or shared documents.' }),
  ST('e1m3', 'e1', 3, 'Evaluator Q&A', '2026-12-15 09:00', '2026-12-20 18:00', { qa: true, acceptsFiles: false, acceptsLinks: false, instructions: 'Answer the evaluator questions and add a short written response.' }),
  ST('e1m4', 'e1', 4, 'Final evaluation & sign-off', '2026-12-22 09:00', '2026-12-28 18:00', { teamSubmits: false, acceptsLinks: false, sessions: 'live', instructions: 'A 1-hour discussion with the team about its final business plan: questions on the financials and the pilot plan, then a 10-minute pitch.' }),
  ST('e2m1', 'e2', 1, 'Problem-solving discussion & summary', '2026-11-25 09:00', '2026-12-20 23:59', { qa: true, acceptsFiles: false, instructions: 'Share the link to your ChatGPT problem-solving discussion and a short summary.' }),
  ST('e3m1', 'e3', 1, 'Idea pitch', '2026-10-05 09:00', '2026-10-25 18:00', { goNoGo: true }),
  ST('e3m2', 'e3', 2, 'Final evaluation', '2026-11-01 09:00', '2026-12-14 18:00', { teamSubmits: false, acceptsLinks: false }),
  ST('e4m1', 'e4', 1, 'Prototype demo', '2026-09-01 09:00', '2026-10-20 18:00', { goNoGo: true, qa: true }),
  ST('e4m2', 'e4', 2, 'Final pitch & sign-off', '2026-11-01 09:00', '2026-11-25 18:00', { sessions: 'live', instructions: 'Final pitch and discussion: a 20-minute demo of the prototype, then questions from the judge.' }),
];

const LOG = [
  { id: 'sl-e3-1', eventId: 'e3', fromStatus: 'live' as const, toStatus: 'participation_closed' as const, byId: 'u-kavita', note: 'All teams submitted their pitch. Judging continues until 14 Dec.', at: at('2026-12-08 18:05') },
  { id: 'sl-e4-1', eventId: 'e4', fromStatus: 'live' as const, toStatus: 'participation_closed' as const, byId: 'u-kavita', note: 'Final pitches received.', at: at('2026-11-26 10:00') },
  { id: 'sl-e4-2', eventId: 'e4', fromStatus: 'participation_closed' as const, toStatus: 'evaluation_closed' as const, byId: 'u-kavita', note: 'All evaluations in.', at: at('2026-11-28 17:00') },
  { id: 'sl-e4-3', eventId: 'e4', fromStatus: 'evaluation_closed' as const, toStatus: 'disclosed' as const, byId: 'u-kavita', note: 'Results disclosed.', at: at('2026-11-30 12:00') },
];

const M = (eventId: string, userId: string, role: s.Role) => ({ eventId, userId, role });
const MEMBERS = [
  M('e1', 'u-rohan-sharma', 'participant'), M('e1', 'u-neha-iyer', 'participant'), M('e1', 'u-aman-verma', 'participant'),
  M('e3', 'u-rohan-sharma', 'participant'), M('e4', 'u-rohan-sharma', 'participant'),
  M('e1', 'u-meera', 'faculty'), M('e3', 'u-meera', 'faculty'), M('e4', 'u-meera', 'faculty'),
  M('e1', 'u-rahul', 'faculty'), M('e2', 'u-rahul', 'faculty'), M('e4', 'u-rahul', 'faculty'),
  M('e1', 'u-arvind', 'judge'), M('e3', 'u-arvind', 'judge'), M('e1', 'u-anita', 'sponsor'),
  M('e2', 'u-sara-thomas', 'participant'), M('e1', 'u-priya', 'judge'),
];

const Q = (id: string, eventId: string | null, authorId: string, when: string, title: string, body: string, status: s.PostStatus, lastActivity?: string) =>
  ({ id, eventId, authorId, title, body, status, createdAt: at(when), lastActivityAt: at(lastActivity || when), ...(status === 'approved' ? { decidedBy: 'u-kavita', decidedAt: at(when) } : {}) });
const QUESTIONS = [
  Q('fq1', 'e1', 'u-rohan-sharma', '2026-12-05 11:00', 'Can a team include students from two colleges?', 'Two of our members study at a different college. Is that allowed, or must the whole team be from one college?', 'approved', '2026-12-06 09:30'),
  Q('fq2', 'e1', 'u-meera', '2026-12-07 10:15', 'Will faculty guides get access to submitted files?', 'As a faculty guide, can we view the files our college teams submitted, or only their status?', 'approved', '2026-12-07 12:00'),
  Q('fq3', null, 'u-aman-verma', '2026-12-08 17:40', 'Is there a certificate for all participants?', 'Will every participant get a certificate, or only the winners and finalists?', 'pending'),
  Q('fq4', 'e1', 'u-rohan-sharma', '2026-12-08 18:30', 'Does the grace period apply to the final deck?', 'If we miss the 12 Dec 18:00 deadline by an hour, can we still upload during the grace period?', 'approved'),
];

const R = (id: string, questionId: string, authorId: string, when: string, body: string, status: s.PostStatus = 'approved') =>
  ({ id, questionId, authorId, body, status, createdAt: at(when), ...(status === 'approved' ? { decidedBy: 'u-kavita', decidedAt: at(when) } : {}) });
const REPLIES = [
  R('fr1', 'fq1', 'u-kavita', '2026-12-05 14:20', 'Yes, a team can mix colleges. The team lead registers the team and shares the join code with the other members.'),
  R('fr2', 'fq1', 'u-neha-iyer', '2026-12-05 16:45', 'Thanks, this helps. Does everyone need a PlacementHub profile first?'),
  R('fr3', 'fq1', 'u-kavita', '2026-12-06 09:30', 'Yes. Every member needs a filled profile before the team can submit.'),
  R('fr4', 'fq2', 'u-kavita', '2026-12-07 12:00', 'Faculty can see the submitted files and status of teams from their own college. Scores and judge comments stay private until results are disclosed.'),
  R('fr5', 'fq4', 'u-neha-iyer', '2026-12-08 19:05', 'I think the one day grace applies to every stage that teams submit, but please confirm.', 'pending'),
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const db = drizzle({ client: neon(url) });
  const USERS = await demoUsers();
  // New accounts are added; existing ones get their username and email from the demo list, and a password only if they have none yet
  await db.insert(s.users).values(USERS).onConflictDoUpdate({
    target: s.users.id,
    set: { username: sql`excluded.username`, email: sql`excluded.email`, passwordHash: sql`coalesce(${s.users.passwordHash}, excluded.password_hash)` },
  });
  // New events are added. Events from an earlier seed (name and status only) get their details once;
  // anything an organiser has already filled in is kept.
  const keep = (col: string) => sql.raw(`coalesce(cms.events.${col}, excluded.${col})`);
  await db.insert(s.events).values(EVENTS).onConflictDoUpdate({
    target: s.events.id,
    set: { description: keep('description'), startsOn: keep('starts_on'), endsOn: keep('ends_on'), sponsor: keep('sponsor'), rules: keep('rules'),
      contactName: keep('contact_name'), contactEmail: keep('contact_email'), contactPhone: keep('contact_phone'), contactHours: keep('contact_hours'), organiserId: keep('organiser_id'),
      // Numbers and mode were added with defaults; take the seed values only while the event still has none of its own details
      mode: sql`case when cms.events.description is null then excluded.mode else cms.events.mode end`,
      capacity: sql`case when cms.events.description is null then excluded.capacity else cms.events.capacity end`,
      teamMin: sql`case when cms.events.description is null then excluded.team_min else cms.events.team_min end`,
      teamMax: sql`case when cms.events.description is null then excluded.team_max else cms.events.team_max end`,
      judgesNeeded: sql`case when cms.events.description is null then excluded.judges_needed else cms.events.judges_needed end` },
  });
  await db.insert(s.stages).values(STAGES).onConflictDoNothing();
  await db.insert(s.eventStatusLog).values(LOG).onConflictDoNothing();
  await db.insert(s.eventMembers).values(MEMBERS).onConflictDoNothing();
  await db.insert(s.forumQuestions).values(QUESTIONS).onConflictDoNothing();
  await db.insert(s.forumReplies).values(REPLIES).onConflictDoNothing();
  console.log(`Seeded ${USERS.length} users, ${EVENTS.length} events, ${STAGES.length} stages, ${MEMBERS.length} memberships, ${QUESTIONS.length} questions, ${REPLIES.length} replies (existing rows kept)`);
}

main().catch(e => { console.error(e); process.exit(1); });
