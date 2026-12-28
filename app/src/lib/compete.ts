/* Teams, submissions, Q&A, judging, sessions, messages, venues, prizes, surveys. */
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import type { Event, Stage, Team, User } from '@/db/schema';
import { canManageEvents, getEventFor, isEditable, stageState } from '@/lib/events';

export const TOPIC_LABEL = { pending: 'Waiting', approved: 'Approved', change: 'Needs a change' } as const;
export const TEAM_BADGE = { active: 's-ok', overdue: 's-red', closed: 's-pend', eliminated: 's-fail' } as const;
export const TICKET_LABEL: Record<string, string> = {
  open: 'Open', awaiting_team: 'Awaiting team', awaiting_organiser: 'Awaiting organiser', resolved: 'Resolved', reopened: 'Reopened',
};

export async function loadEvent(u: User, id: string) {
  return getEventFor(u, id);
}

export const isOrg = (u: User) => canManageEvents(u);
export const canEditEvent = (u: User, e: Event) => isOrg(u) && isEditable(e);

export async function myTeam(eventId: string, userId: string) {
  const [row] = await db().select({ team: s.teams }).from(s.teamMembers)
    .innerJoin(s.teams, eq(s.teams.id, s.teamMembers.teamId))
    .where(and(eq(s.teamMembers.userId, userId), eq(s.teams.eventId, eventId))).limit(1);
  return row?.team ?? null;
}

/** Every team the person is on in this event (normally one; the demo data has a student on two) */
export async function myTeams(eventId: string, userId: string) {
  const rows = await db().select({ team: s.teams }).from(s.teamMembers)
    .innerJoin(s.teams, eq(s.teams.id, s.teamMembers.teamId))
    .where(and(eq(s.teamMembers.userId, userId), eq(s.teams.eventId, eventId))).orderBy(asc(s.teams.name));
  return rows.map(r => r.team);
}

export async function teamsOf(eventId: string, college?: string | null) {
  const rows = await db().select().from(s.teams).where(eq(s.teams.eventId, eventId)).orderBy(asc(s.teams.name));
  if (!college) return rows;
  const members = await db().select({ teamId: s.teamMembers.teamId, college: s.users.college })
    .from(s.teamMembers).innerJoin(s.users, eq(s.users.id, s.teamMembers.userId))
    .where(inArray(s.teamMembers.teamId, rows.map(t => t.id)));
  const ok = new Set(members.filter(m => m.college === college).map(m => m.teamId));
  return rows.filter(t => ok.has(t.id));
}

export async function membersOfTeam(teamId: string) {
  return db().select({ id: s.users.id, name: s.users.name, email: s.users.email, college: s.users.college, role: s.users.role })
    .from(s.teamMembers).innerJoin(s.users, eq(s.users.id, s.teamMembers.userId))
    .where(eq(s.teamMembers.teamId, teamId)).orderBy(asc(s.users.name));
}

export async function teamWithMembers(eventId: string) {
  const teams = await teamsOf(eventId);
  const ids = teams.map(t => t.id);
  const mem = ids.length ? await db().select({ teamId: s.teamMembers.teamId, id: s.users.id, name: s.users.name, college: s.users.college })
    .from(s.teamMembers).innerJoin(s.users, eq(s.users.id, s.teamMembers.userId)).where(inArray(s.teamMembers.teamId, ids)) : [];
  const by = new Map<string, { id: string; name: string; college: string | null }[]>();
  for (const m of mem) { const list = by.get(m.teamId) ?? []; list.push({ id: m.id, name: m.name, college: m.college }); by.set(m.teamId, list); }
  return teams.map(t => ({ ...t, members: by.get(t.id) ?? [] }));
}

export function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

export async function submissionsOf(teamId: string, stageId?: string) {
  const q = db().select().from(s.submissions).where(stageId ? and(eq(s.submissions.teamId, teamId), eq(s.submissions.stageId, stageId)) : eq(s.submissions.teamId, teamId)).orderBy(desc(s.submissions.version));
  return q;
}

export async function latestSubmission(teamId: string, stageId: string) {
  const [row] = await db().select().from(s.submissions)
    .where(and(eq(s.submissions.teamId, teamId), eq(s.submissions.stageId, stageId)))
    .orderBy(desc(s.submissions.version)).limit(1);
  return row ?? null;
}

export const canSubmitNow = (e: Event, st: Stage, team: Team, now = new Date()) =>
  e.status === 'live' && team.status === 'active' && st.teamSubmits && (stageState(st, now) === 'open' || stageState(st, now) === 'grace');

export async function ticketsOf(eventId: string, teamId?: string) {
  const where = teamId ? and(eq(s.qaTickets.eventId, eventId), eq(s.qaTickets.teamId, teamId)) : eq(s.qaTickets.eventId, eventId);
  return db().select().from(s.qaTickets).where(where).orderBy(desc(s.qaTickets.createdAt));
}

export const ticketMessages = (ticketId: string) =>
  db().select({ id: s.qaMessages.id, body: s.qaMessages.body, at: s.qaMessages.at, byId: s.qaMessages.byId, by: s.users.name })
    .from(s.qaMessages).innerJoin(s.users, eq(s.users.id, s.qaMessages.byId))
    .where(eq(s.qaMessages.ticketId, ticketId)).orderBy(asc(s.qaMessages.at));

export const rubricOf = (eventId: string) =>
  db().select().from(s.rubricCriteria).where(eq(s.rubricCriteria.eventId, eventId)).orderBy(asc(s.rubricCriteria.seq));

export const evalsFor = (stageId: string, teamId?: string) =>
  db().select().from(s.evaluations).where(teamId ? and(eq(s.evaluations.stageId, stageId), eq(s.evaluations.teamId, teamId)) : eq(s.evaluations.stageId, stageId));

export const resultsOf = (stageId: string) => db().select().from(s.stageResults).where(eq(s.stageResults.stageId, stageId));
export const publishedAt = async (stageId: string) => {
  const [r] = await db().select().from(s.stagePublished).where(eq(s.stagePublished.stageId, stageId)).limit(1);
  return r ?? null;
};

export const slotsOf = (stageId: string) =>
  db().select().from(s.sessionSlots).where(eq(s.sessionSlots.stageId, stageId)).orderBy(asc(s.sessionSlots.startsAt));

export const windowOf = async (stageId: string) => {
  const [w] = await db().select().from(s.sessionWindows).where(eq(s.sessionWindows.stageId, stageId)).limit(1);
  return w ?? null;
};

export async function venuesOf(eventId: string) {
  return db().select({ id: s.venues.id, label: s.venues.label, address: s.venues.address, maps: s.venues.maps, at: s.venues.at, by: s.users.name })
    .from(s.venues).leftJoin(s.users, eq(s.users.id, s.venues.byId)).where(and(eq(s.venues.eventId, eventId), isNull(s.venues.deletedAt))).orderBy(asc(s.venues.at));
}

// Venues that were removed and can still be restored, newest first
export async function deletedVenuesOf(eventId: string) {
  return db().select({ id: s.venues.id, label: s.venues.label, address: s.venues.address, deletedAt: s.venues.deletedAt })
    .from(s.venues).where(and(eq(s.venues.eventId, eventId), isNotNull(s.venues.deletedAt))).orderBy(desc(s.venues.deletedAt));
}

export const announcementsOf = (eventId: string) =>
  db().select({ id: s.announcements.id, title: s.announcements.title, body: s.announcements.body, at: s.announcements.at, by: s.users.name })
    .from(s.announcements).leftJoin(s.users, eq(s.users.id, s.announcements.byId)).where(eq(s.announcements.eventId, eventId)).orderBy(desc(s.announcements.at));

export async function threadsOf(eventId: string, userId?: string) {
  const where = userId ? and(eq(s.messageThreads.eventId, eventId), eq(s.messageThreads.userId, userId)) : eq(s.messageThreads.eventId, eventId);
  return db().select({ id: s.messageThreads.id, subject: s.messageThreads.subject, userId: s.messageThreads.userId, createdAt: s.messageThreads.createdAt, who: s.users.name })
    .from(s.messageThreads).innerJoin(s.users, eq(s.users.id, s.messageThreads.userId)).where(where).orderBy(desc(s.messageThreads.createdAt));
}

export const postsOf = (threadId: string) =>
  db().select({ id: s.messagePosts.id, body: s.messagePosts.body, at: s.messagePosts.at, by: s.users.name, byId: s.messagePosts.byId })
    .from(s.messagePosts).innerJoin(s.users, eq(s.users.id, s.messagePosts.byId)).where(eq(s.messagePosts.threadId, threadId)).orderBy(asc(s.messagePosts.at));

export const payoutsOf = (eventId: string) => db().select().from(s.payouts).where(eq(s.payouts.eventId, eventId));
export const surveysOf = (eventId: string) => db().select().from(s.surveys).where(eq(s.surveys.eventId, eventId));

export async function notify(userIds: string[], title: string, body: string, href?: string, eventId?: string | null) {
  if (!userIds.length) return;
  await db().insert(s.notifications).values(userIds.map(userId => ({
    id: `n-${crypto.randomUUID()}`, userId, eventId: eventId ?? null, title, body, href: href ?? null,
  })));
}

export async function unreadCount(userId: string) {
  const [r] = await db().select({ n: sql<number>`count(*)::int` }).from(s.notifications).where(and(eq(s.notifications.userId, userId), eq(s.notifications.read, false)));
  return r?.n ?? 0;
}

export const inboxOf = (userId: string) =>
  db().select().from(s.notifications).where(eq(s.notifications.userId, userId)).orderBy(desc(s.notifications.at)).limit(80);

/* Colleges in use. Disabled records are kept but left out (the Colleges screen can show them). */
export const collegesAll = () => db().select().from(s.colleges).where(isNull(s.colleges.disabledAt)).orderBy(asc(s.colleges.name));
export const auditAll = (limit = 80) =>
  db().select({ id: s.auditLog.id, at: s.auditLog.at, action: s.auditLog.action, object: s.auditLog.object, note: s.auditLog.note, eventId: s.auditLog.eventId, who: s.users.name })
    .from(s.auditLog).leftJoin(s.users, eq(s.users.id, s.auditLog.actorId)).orderBy(desc(s.auditLog.at)).limit(limit);


export const MAPS_OK = (u: string) => /^https:\/\/(www\.google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps)(\/|\?|$)\S*/i.test(u);
