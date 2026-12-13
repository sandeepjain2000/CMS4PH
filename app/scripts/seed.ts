/* Demo data for the QA environment, matching the wireframe's people and events.
   Safe to run repeatedly: existing rows are left as they are. */
import { config } from 'dotenv';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { eq, sql } from 'drizzle-orm';
import * as s from '../src/db/schema';
import { DEMO_ACCOUNTS } from '../src/lib/demo-accounts';
import { hashPassword } from '../src/lib/password';

config({ path: '.env.local' });

const at = (x: string) => new Date(x.replace(' ', 'T') + ':00+05:30');
const WIT = 'Westbridge Institute of Technology', NCE = 'Northfield College of Engineering';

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

  await db.insert(s.colleges).values([
    { id: 'c1', name: WIT, shortName: 'WIT', address: 'Senapati Bapat Road, Shivajinagar', city: 'Pune', state: 'Maharashtra', pin: '411016', maps: 'https://maps.app.goo.gl/WestbridgeWIT', guides: 'Prof. Meera Nair', verifiedBy: 'u-meera', verifiedAt: at('2026-12-02 11:30') },
    { id: 'c2', name: NCE, shortName: 'NCE', address: 'Gangapur Road, near Someshwar Temple', city: 'Nashik', state: 'Maharashtra', pin: '422013', maps: 'https://maps.app.goo.gl/NorthfieldNCE', guides: 'Prof. Rahul Bose' },
  ]).onConflictDoNothing();

  const TEAMS = [
    { id: 't-ql', eventId: 'e1', name: 'Quantum Ledger', leadId: 'u-rohan-sharma', topic: 'AI-assisted invoice financing for MSMEs', topicStatus: 'approved' as const, status: 'active' as const, createdAt: at('2026-11-02 10:05') },
    { id: 't-st', eventId: 'e2', name: 'Sara Thomas', leadId: 'u-sara-thomas', topic: 'Traffic congestion at school gates', topicStatus: 'approved' as const, status: 'active' as const, createdAt: at('2026-11-26 10:00') },
    { id: 't-gl', eventId: 'e3', name: 'Green Loop', leadId: 'u-rohan-sharma', topic: 'Campus food-waste marketplace', topicStatus: 'approved' as const, status: 'active' as const, createdAt: at('2026-10-06 10:00') },
    { id: 't-mm', eventId: 'e4', name: 'Metro Minds', leadId: 'u-rohan-sharma', topic: 'Bus arrival prediction for depots', topicStatus: 'approved' as const, status: 'active' as const, award: 'Runner-up', createdAt: at('2026-09-03 10:00') },
  ];
  await db.insert(s.teams).values(TEAMS).onConflictDoNothing();
  await db.insert(s.teamMembers).values([
    { teamId: 't-ql', userId: 'u-rohan-sharma' }, { teamId: 't-ql', userId: 'u-neha-iyer' }, { teamId: 't-ql', userId: 'u-aman-verma' },
    { teamId: 't-st', userId: 'u-sara-thomas' },
    { teamId: 't-gl', userId: 'u-rohan-sharma' }, { teamId: 't-gl', userId: 'u-neha-iyer' },
    { teamId: 't-mm', userId: 'u-rohan-sharma' }, { teamId: 't-mm', userId: 'u-aman-verma' },
  ]).onConflictDoNothing();

  await db.insert(s.submissions).values([
    { id: 's-ql-m1', teamId: 't-ql', stageId: 'e1m1', version: 2, status: 'submitted', summary: 'Added the pilot city survey.', files: JSON.stringify([{ name: 'quantum-ledger-business-brief.pdf' }]), links: '[]', byId: 'u-rohan-sharma', at: at('2026-11-30 16:42') },
    { id: 's-ql-m2', teamId: 't-ql', stageId: 'e1m2', version: 1, status: 'submitted', summary: 'Final deck with the pilot-city go-to-market.', files: JSON.stringify([{ name: 'quantum-ledger-deck-v1.pptx' }]), links: JSON.stringify([{ url: 'https://chatgpt.com/share/demo', label: 'Market sizing' }]), byId: 'u-rohan-sharma', at: at('2026-12-06 19:10') },
    { id: 's-st-m1', teamId: 't-st', stageId: 'e2m1', version: 1, status: 'submitted', summary: 'Summary of options considered.', files: '[]', links: JSON.stringify([{ url: 'https://chatgpt.com/share/demo2', label: 'Discussion' }]), byId: 'u-sara-thomas', at: at('2026-12-08 21:00') },
    { id: 's-gl-m1', teamId: 't-gl', stageId: 'e3m1', version: 1, status: 'submitted', summary: 'Idea pitch.', files: JSON.stringify([{ name: 'green-loop-pitch.pdf' }]), links: '[]', byId: 'u-rohan-sharma', at: at('2026-10-20 16:00') },
    { id: 's-mm-m1', teamId: 't-mm', stageId: 'e4m1', version: 1, status: 'submitted', summary: 'Prototype demo.', files: JSON.stringify([{ name: 'metro-minds-prototype.pdf' }]), links: '[]', byId: 'u-rohan-sharma', at: at('2026-10-18 12:00') },
    { id: 's-mm-m2', teamId: 't-mm', stageId: 'e4m2', version: 1, status: 'submitted', summary: 'Final pitch.', files: JSON.stringify([{ name: 'metro-minds-final.pptx' }]), links: '[]', byId: 'u-rohan-sharma', at: at('2026-11-24 15:00') },
  ]).onConflictDoNothing();

  await db.insert(s.qaTickets).values([
    { id: 'Q-003', eventId: 'e1', teamId: 't-ql', stageId: 'e1m2', subject: 'Unit economics for the pilot city', status: 'awaiting_organiser', createdAt: at('2026-12-07 10:15') },
    { id: 'Q-004', eventId: 'e1', teamId: 't-ql', stageId: 'e1m2', subject: 'Confirm pilot partner letter', status: 'awaiting_team', createdAt: at('2026-12-08 17:45') },
  ]).onConflictDoNothing();
  await db.insert(s.qaMessages).values([
    { id: 'qm1', ticketId: 'Q-003', byId: 'u-kavita', body: 'What is the expected cost to acquire one MSME customer in the pilot city, and when do you expect to break even?', at: at('2026-12-07 10:15') },
    { id: 'qm2', ticketId: 'Q-003', byId: 'u-rohan-sharma', body: 'We estimate INR 2,400 per customer with break-even in month 14.', at: at('2026-12-07 18:02') },
    { id: 'qm3', ticketId: 'Q-004', byId: 'u-kavita', body: 'Slide 11 mentions a pilot partner. Can you upload the signed letter of intent?', at: at('2026-12-08 17:45') },
  ]).onConflictDoNothing();

  await db.insert(s.rubricCriteria).values([
    { id: 'rc1', eventId: 'e1', seq: 1, key: 'problem', label: 'Problem' },
    { id: 'rc2', eventId: 'e1', seq: 2, key: 'model', label: 'Business model' },
    { id: 'rc3', eventId: 'e1', seq: 3, key: 'fin', label: 'Financials' },
    { id: 'rc4', eventId: 'e1', seq: 4, key: 'pres', label: 'Presentation' },
    { id: 'rc5', eventId: 'e3', seq: 1, key: 'problem', label: 'Problem' },
    { id: 'rc6', eventId: 'e3', seq: 2, key: 'impact', label: 'Impact' },
    { id: 'rc7', eventId: 'e4', seq: 1, key: 'problem', label: 'Problem' },
    { id: 'rc8', eventId: 'e4', seq: 2, key: 'demo', label: 'Prototype' },
  ]).onConflictDoNothing();

  await db.insert(s.evaluations).values([
    { id: 'v-ql-org', teamId: 't-ql', stageId: 'e1m1', judgeId: 'u-kavita', organiserReview: true, scores: '{}', rec: 'Go', internal: 'Strong founder-market fit.', external: 'Clear problem and good early evidence.', status: 'submitted', at: at('2026-11-30 21:00') },
    { id: 'v-gl-org', teamId: 't-gl', stageId: 'e3m1', judgeId: 'u-kavita', organiserReview: true, scores: '{}', rec: 'Go', status: 'submitted', at: at('2026-10-27 18:00') },
    { id: 'v-mm-j', teamId: 't-mm', stageId: 'e4m2', judgeId: 'u-arvind', organiserReview: false, scores: JSON.stringify({ problem: 8, demo: 8 }), rec: '', external: 'Good structure. Add a comparison with existing alternatives.', status: 'submitted', at: at('2026-11-28 18:00') },
  ]).onConflictDoNothing();
  await db.insert(s.stageResults).values([
    { stageId: 'e1m1', teamId: 't-ql', decision: 'Go' },
    { stageId: 'e3m1', teamId: 't-gl', decision: 'Go' },
    { stageId: 'e4m2', teamId: 't-mm', decision: 'Runner-up' },
  ]).onConflictDoNothing();
  await db.insert(s.stagePublished).values([
    { stageId: 'e1m1', at: at('2026-12-01 09:30'), byId: 'u-kavita' },
    { stageId: 'e3m1', at: at('2026-10-28 10:00'), byId: 'u-kavita' },
    { stageId: 'e4m2', at: at('2026-12-02 11:00'), byId: 'u-kavita' },
  ]).onConflictDoNothing();
  await db.insert(s.judgeAssignments).values([
    { stageId: 'e1m4', teamId: 't-ql', judgeId: 'u-arvind' },
    { stageId: 'e3m2', teamId: 't-gl', judgeId: 'u-arvind' },
    { stageId: 'e4m2', teamId: 't-mm', judgeId: 'u-arvind' },
  ]).onConflictDoNothing();
  await db.insert(s.finalsStarted).values([{ stageId: 'e3m2', at: at('2026-12-01 09:00') }, { stageId: 'e4m2', at: at('2026-11-26 09:00') }]).onConflictDoNothing();

  await db.insert(s.sessionWindows).values([
    { stageId: 'e1m4', fromDate: '2026-12-22', toDate: '2026-12-23', startTime: '11:00', endTime: '16:00', lenMinutes: 60, bookingOpen: true, openedAt: at('2026-12-08 10:00') },
  ]).onConflictDoNothing();
  const slot = (id: string, day: string, h: number, judgeId?: string, teamId?: string) => ({
    id, stageId: 'e1m4', startsAt: at(`${day} ${String(h).padStart(2, '0')}:00`), endsAt: at(`${day} ${String(h + 1).padStart(2, '0')}:00`),
    judgeId: judgeId ?? null, teamId: teamId ?? null, meetUrl: null as string | null, recordingUrl: null as string | null,
  });
  await db.insert(s.sessionSlots).values([
    slot('sl-2211', '2026-12-22', 11, 'u-arvind', 't-ql'), slot('sl-2212', '2026-12-22', 12, 'u-arvind'),
    slot('sl-2213', '2026-12-22', 13, 'u-arvind'), slot('sl-2214', '2026-12-22', 14, 'u-priya'),
    slot('sl-2215', '2026-12-22', 15), slot('sl-2311', '2026-12-23', 11, 'u-priya'),
    slot('sl-2312', '2026-12-23', 12), slot('sl-2313', '2026-12-23', 13), slot('sl-2314', '2026-12-23', 14), slot('sl-2315', '2026-12-23', 15),
  ]).onConflictDoNothing();

  await db.insert(s.messageThreads).values([{ id: 'th1', eventId: 'e1', userId: 'u-rohan-sharma', subject: 'Presenting remotely on 22 Dec', createdAt: at('2026-12-08 19:30') }]).onConflictDoNothing();
  await db.insert(s.messagePosts).values([
    { id: 'mp1', threadId: 'th1', byId: 'u-rohan-sharma', body: 'Two of our members will be travelling on 22 Dec. Can we do the final session with the judge over Microsoft Teams?', at: at('2026-12-08 19:30') },
    { id: 'mp2', threadId: 'th1', byId: 'u-kavita', body: 'Yes. All final sessions with judges are on Microsoft Teams this year.', at: at('2026-12-09 09:15') },
  ]).onConflictDoNothing();
  await db.insert(s.announcements).values([
    { id: 'an1', eventId: 'e1', title: 'Final sessions are on Microsoft Teams', body: 'Judges book slots. Your Teams link appears on Sessions once a slot is given to your team.', byId: 'u-kavita', at: at('2026-12-09 10:00') },
  ]).onConflictDoNothing();
  await db.insert(s.venues).values([
    { id: 'vn1', eventId: 'e1', label: 'Final sessions with judges', address: 'Seminar Hall 2, Block C, Westbridge Institute of Technology, Senapati Bapat Road, Pune 411016', maps: 'https://maps.app.goo.gl/WestbridgeBlockC', byId: 'u-meera', at: at('2026-12-05 11:00') },
  ]).onConflictDoNothing();
  await db.update(s.events).set({ prizeEnabled: true, prizeWinner: 50000, prizeRunnerUp: 25000, prizeFinalist: 10000 }).where(eq(s.events.id, 'e1'));
  await db.update(s.events).set({ prizeEnabled: true, prizeWinner: 25000, prizeRunnerUp: 15000, prizeFinalist: 5000 }).where(eq(s.events.id, 'e4'));
  await db.insert(s.payouts).values([
    { eventId: 'e4', teamId: 't-mm', award: 'Runner-up', amount: 15000, status: 'requested', requestedAt: at('2026-12-02 11:00') },
  ]).onConflictDoNothing();
  await db.insert(s.surveys).values([{ id: 'sv-e4', eventId: 'e4', title: 'How was Smart Mobility Hackathon?', body: 'A 1–5 rating for the organisers.', open: true }]).onConflictDoNothing();
  await db.insert(s.notifications).values([
    { id: 'n1', userId: 'u-rohan-sharma', eventId: 'e1', title: 'New question Q-004 from the organiser', body: 'Confirm pilot partner letter.', href: '/events/e1/qa', at: at('2026-12-08 17:45') },
    { id: 'n2', userId: 'u-arvind', eventId: 'e1', title: 'Book your session slots', body: 'Final evaluation · 22–23 Dec.', href: '/events/e1/sessions', at: at('2026-12-09 08:00') },
  ]).onConflictDoNothing();

  console.log(`Seeded ${USERS.length} users, ${EVENTS.length} events, ${STAGES.length} stages, ${MEMBERS.length} memberships, ${QUESTIONS.length} questions, ${REPLIES.length} replies, ${TEAMS.length} teams (existing rows kept)`);
}

main().catch(e => { console.error(e); process.exit(1); });
