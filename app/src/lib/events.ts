/* Events and stages: lifecycle, stage timing, access and queries. */
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { EVENT_STATUS, type Event, type EventStatus, type Role, type Stage, type User } from '@/db/schema';
import { can } from '@/lib/permissions';

/* ---------- lifecycle ---------- */
export const STATUS_LABEL: Record<EventStatus, string> = {
  draft: 'Draft', live: 'Live', participation_closed: 'Closed for participants', evaluation_closed: 'Closed for judges and organiser', disclosed: 'Results disclosed',
};
export const STATUS_BADGE: Record<EventStatus, string> = { draft: 's-pend', live: 's-ok', participation_closed: 's-warn', evaluation_closed: 's-pend', disclosed: 's-pend' };

// What moving to the next status does, shown before the organiser confirms
export const NEXT_STEP: Partial<Record<EventStatus, { to: EventStatus; action: string; explain: string; danger?: boolean }>> = {
  draft: { to: 'live', action: 'Publish the event', explain: 'Students, faculty, judges and the sponsor linked to the event can see it. Stage dates and settings stay editable.' },
  live: { to: 'participation_closed', action: 'Close for participants', explain: 'Participants can no longer submit or reply. They keep read-only access. Judges and you can then only add inputs to the last stage.', danger: true },
  participation_closed: { to: 'evaluation_closed', action: 'Close for judges and organiser', explain: 'Evaluation is frozen and every record becomes read-only.', danger: true },
  evaluation_closed: { to: 'disclosed', action: 'Disclose results', explain: 'Releases final results and judge feedback to participants and faculty. This is the last step and cannot be undone.', danger: true },
};
export const statusIndex = (st: EventStatus) => EVENT_STATUS.indexOf(st);
// Details and stages can be changed until evaluation is closed
export const isEditable = (e: Pick<Event, 'status'>) => statusIndex(e.status) < statusIndex('evaluation_closed');

/* ---------- stage timing (IST) ---------- */
export const GRACE_MS = 24 * 3600 * 1000;
export type StageState = 'upcoming' | 'open' | 'grace' | 'completed';
export function stageState(st: Pick<Stage, 'opensAt' | 'deadlineAt' | 'teamSubmits'>, now = new Date()): StageState {
  const t = now.getTime();
  if (t < st.opensAt.getTime()) return 'upcoming';
  if (t <= st.deadlineAt.getTime()) return 'open';
  if (st.teamSubmits && t <= st.deadlineAt.getTime() + GRACE_MS) return 'grace';
  return 'completed';
}
export const STAGE_BADGE: Record<StageState, [string, string]> = {
  upcoming: ['s-pend', 'Upcoming'], open: ['s-ok', 'Open'], grace: ['s-red', 'Grace period'], completed: ['s-pend', 'Completed'],
};

// <input type="datetime-local"> values are IST wall-clock times
const IST_MS = 330 * 60000;
export const toInputIST = (d: Date | null | undefined) => (d ? new Date(d.getTime() + IST_MS).toISOString().slice(0, 16) : '');
export function fromInputIST(v: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(v + ':00+05:30');
  return isNaN(d.getTime()) ? null : d;
}
export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v + 'T00:00:00Z').getTime());

/* ---------- access ---------- */
export const canManageEvents = (u: Pick<User, 'role'> | null) => can(u, 'events.manage');

// Roles a user holds in an event (participant, faculty, judge, sponsor)
export async function rolesIn(u: User, eventId: string): Promise<Role[]> {
  const rows = await db().select({ role: s.eventMembers.role }).from(s.eventMembers)
    .where(and(eq(s.eventMembers.eventId, eventId), eq(s.eventMembers.userId, u.id)));
  return rows.map(r => r.role);
}

// Organisers see every event; others see non-draft events they belong to
export async function getEventFor(u: User, id: string): Promise<{ event: Event; roles: Role[] } | null> {
  const [event] = await db().select().from(s.events).where(eq(s.events.id, id)).limit(1);
  if (!event) return null;
  if (canManageEvents(u)) return { event, roles: [] };
  if (event.status === 'draft' || event.archivedAt) return null;
  const roles = await rolesIn(u, id);
  return roles.length ? { event, roles } : null;
}

export const stagesOf = (eventId: string) => db().select().from(s.stages).where(and(eq(s.stages.eventId, eventId), isNull(s.stages.deletedAt))).orderBy(asc(s.stages.seq));
// Stages that were deleted and can still be restored, newest first
export const deletedStagesOf = (eventId: string) => db().select().from(s.stages).where(and(eq(s.stages.eventId, eventId), isNotNull(s.stages.deletedAt))).orderBy(desc(s.stages.deletedAt));

/* Correlated subqueries name the outer table in full (cms.events.id). Drizzle writes ${s.events.id}
   as a bare "id", which inside the subquery would mean the inner table's own id. */
const stageCount = sql<number>`(select count(*)::int from cms.stages st where st.event_id = cms.events.id and st.deleted_at is null)`;
const memberCount = (role: Role) => sql<number>`(select count(*)::int from cms.event_members m where m.event_id = cms.events.id and m.role = ${role})`;

export async function listAllEvents() {
  return db().select({
    id: s.events.id, name: s.events.name, status: s.events.status, mode: s.events.mode, startsOn: s.events.startsOn, endsOn: s.events.endsOn, sponsor: s.events.sponsor, archivedAt: s.events.archivedAt,
    stages: stageCount, participants: memberCount('participant'), judges: memberCount('judge'), judgesNeeded: s.events.judgesNeeded,
  }).from(s.events).orderBy(asc(sql`array_position(array['live','draft','participation_closed','evaluation_closed','disclosed'], ${s.events.status})`), asc(s.events.name));
}

// Non-draft events a person takes part in, with the role(s) they hold
export async function listMyEvents(u: User) {
  const rows = await db().select({
    id: s.events.id, name: s.events.name, status: s.events.status, mode: s.events.mode, startsOn: s.events.startsOn, endsOn: s.events.endsOn, role: s.eventMembers.role, stages: stageCount,
  }).from(s.events).innerJoin(s.eventMembers, eq(s.eventMembers.eventId, s.events.id))
    .where(and(eq(s.eventMembers.userId, u.id), ne(s.events.status, 'draft'), isNull(s.events.archivedAt)))
    .orderBy(asc(sql`array_position(array['live','participation_closed','evaluation_closed','disclosed'], ${s.events.status})`), asc(s.events.name));
  const by = new Map<string, (typeof rows)[number] & { roles: Role[] }>();
  for (const r of rows) { const x = by.get(r.id); if (x) x.roles.push(r.role); else by.set(r.id, { ...r, roles: [r.role] }); }
  return [...by.values()];
}

export const hasAnyEvent = async (u: User) =>
  canManageEvents(u) || (await db().select({ n: sql<number>`1` }).from(s.eventMembers).innerJoin(s.events, eq(s.events.id, s.eventMembers.eventId))
    .where(and(eq(s.eventMembers.userId, u.id), ne(s.events.status, 'draft'), isNull(s.events.archivedAt))).limit(1)).length > 0;

export const facultyAccounts = () => db().select({ id: s.users.id, name: s.users.name, college: s.users.college }).from(s.users)
  .where(and(eq(s.users.role, 'faculty'), ne(s.users.status, 'disabled'))).orderBy(asc(s.users.name));

// Judge or sponsor accounts that can be added to an event (org is the company or institution)
export const accountsWithRole = (role: 'judge' | 'sponsor') => db().select({ id: s.users.id, name: s.users.name, college: s.users.org }).from(s.users)
  .where(and(eq(s.users.role, role), ne(s.users.status, 'disabled'))).orderBy(asc(s.users.name));

export async function membersOf(eventId: string, roles: Role[]) {
  return db().select({ id: s.users.id, name: s.users.name, role: s.eventMembers.role, college: s.users.college, org: s.users.org })
    .from(s.eventMembers).innerJoin(s.users, eq(s.users.id, s.eventMembers.userId))
    .where(and(eq(s.eventMembers.eventId, eventId), inArray(s.eventMembers.role, roles))).orderBy(asc(s.users.name));
}

export const statusHistory = (eventId: string) => db().select({
  id: s.eventStatusLog.id, from: s.eventStatusLog.fromStatus, to: s.eventStatusLog.toStatus, note: s.eventStatusLog.note, at: s.eventStatusLog.at, by: s.users.name,
}).from(s.eventStatusLog).leftJoin(s.users, eq(s.users.id, s.eventStatusLog.byId)).where(eq(s.eventStatusLog.eventId, eventId)).orderBy(asc(s.eventStatusLog.at));

/* ---------- validation ---------- */
export type Errors = Record<string, string>;
const fmtShort = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// Stages run in order: a stage opens at or after the previous deadline and its deadline is on or before the next stage opens
export function checkStageOrder(opens: Date, deadline: Date, prev: Stage | undefined, next: Stage | undefined): Errors {
  const e: Errors = {};
  if (prev && opens < prev.deadlineAt) e.opens = `Stage ${prev.seq} (${prev.name}) is due ${fmtShort.format(prev.deadlineAt)}. This stage must open at or after that.`;
  if (next && deadline > next.opensAt) e.deadline = `Stage ${next.seq} (${next.name}) opens ${fmtShort.format(next.opensAt)}. The deadline must be on or before that.`;
  return e;
}
