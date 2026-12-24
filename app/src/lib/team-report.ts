/* The teams and members report: every team and every team member across all events, with their statuses,
   filtered and sorted by a plain query. Two views of the same data: one row per team, or one row per member. */
import { and, asc, desc, eq, ilike, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db, schema as s } from '@/db';

export const REPORT_PAGE = 50;
export const REPORT_EXPORT_MAX = 20000;
export const TEAM_STATUSES = ['active', 'overdue', 'closed', 'eliminated'] as const;
export const TOPIC_STATUSES = ['pending', 'approved', 'change'] as const;
export const EVENT_STATUSES = ['draft', 'live', 'participation_closed', 'evaluation_closed', 'disclosed'] as const;

export type ReportFilter = { q?: string; event?: string; eventStatus?: string; teamStatus?: string; topicStatus?: string; college?: string; role?: string; cert?: string; sort?: string; dir?: string; page?: number };

const lead = alias(s.users, 'lead');
const isIn = <T extends readonly string[]>(list: T, v?: string): v is T[number] => !!v && (list as readonly string[]).includes(v);
const like = (q: string) => `%${q.replace(/[\\%_]/g, m => '\\' + m)}%`;

// Correlated sub-queries name the outer table in full (cms.teams.id), as in lib/events.ts
const memberCount = sql<number>`(select count(*)::int from cms.team_members tm where tm.team_id = cms.teams.id)`;
const memberNames = sql<string>`coalesce((select string_agg(u.name, ', ' order by u.name) from cms.team_members tm join cms.users u on u.id = tm.user_id where tm.team_id = cms.teams.id), '')`;
const submittedCount = sql<number>`(select count(distinct su.stage_id)::int from cms.submissions su where su.team_id = cms.teams.id and su.status = 'submitted')`;
const stageCount = sql<number>`(select count(*)::int from cms.stages st where st.event_id = cms.events.id and st.team_submits)`;
const isLead = sql<boolean>`(cms.teams.lead_id = cms.users.id)`;
const hasCert = sql<boolean>`exists (select 1 from cms.certificates c where c.event_id = cms.events.id and c.user_id = cms.users.id)`;

function common(f: ReportFilter) {
  const c: (SQL | undefined)[] = [];
  if (f.event) c.push(eq(s.teams.eventId, f.event));
  if (isIn(EVENT_STATUSES, f.eventStatus)) c.push(eq(s.events.status, f.eventStatus));
  if (isIn(TEAM_STATUSES, f.teamStatus)) c.push(eq(s.teams.status, f.teamStatus));
  if (isIn(TOPIC_STATUSES, f.topicStatus)) c.push(eq(s.teams.topicStatus, f.topicStatus));
  return c;
}

function teamWhere(f: ReportFilter) {
  const c = common(f), q = f.q?.trim().slice(0, 100);
  if (f.college) c.push(sql`exists (select 1 from cms.team_members tm join cms.users u on u.id = tm.user_id where tm.team_id = cms.teams.id and u.college = ${f.college})`);
  if (q) {
    const p = like(q);
    c.push(or(ilike(s.teams.name, p), ilike(s.teams.topic, p), ilike(s.events.name, p),
      sql`exists (select 1 from cms.team_members tm join cms.users u on u.id = tm.user_id where tm.team_id = cms.teams.id and (u.name ilike ${p} or u.email ilike ${p} or u.participant_code ilike ${p} or u.college ilike ${p}))`));
  }
  return and(...c);
}

function memberWhere(f: ReportFilter) {
  const c = common(f), q = f.q?.trim().slice(0, 100);
  if (f.college) c.push(eq(s.users.college, f.college));
  if (f.role === 'lead') c.push(sql`cms.teams.lead_id = cms.users.id`);
  if (f.role === 'member') c.push(sql`cms.teams.lead_id <> cms.users.id`);
  if (f.cert === 'yes') c.push(hasCert);
  if (f.cert === 'no') c.push(sql`not ${hasCert}`);
  if (q) {
    const p = like(q);
    c.push(or(ilike(s.users.name, p), ilike(s.users.email, p), ilike(s.users.participantCode, p), ilike(s.users.college, p), ilike(s.teams.name, p), ilike(s.teams.topic, p), ilike(s.events.name, p)));
  }
  return and(...c);
}

const ci = (col: AnyColumn) => sql`lower(${col})`;   // names sort without regard to capital letters
const TEAM_SORTS: Record<string, AnyColumn | SQL> = {
  event: ci(s.events.name), eventStatus: s.events.status, team: ci(s.teams.name), teamStatus: s.teams.status, topicStatus: s.teams.topicStatus,
  lead: ci(lead.name), members: memberCount, submissions: submittedCount,
};
const MEMBER_SORTS: Record<string, AnyColumn | SQL> = {
  name: ci(s.users.name), code: s.users.participantCode, college: ci(s.users.college), role: isLead, team: ci(s.teams.name), teamStatus: s.teams.status,
  event: ci(s.events.name), eventStatus: s.events.status, topicStatus: s.teams.topicStatus, certificate: hasCert, account: s.users.status,
};
const paging = (total: number, f: ReportFilter, all?: boolean) => {
  const size = all ? REPORT_EXPORT_MAX : REPORT_PAGE, pages = Math.max(1, Math.ceil(total / size));
  const page = all ? 1 : Math.min(Math.max(1, Math.floor(f.page || 1)), pages);
  return { size, pages, page, offset: (page - 1) * size };
};

export async function queryTeams(f: ReportFilter, o: { all?: boolean } = {}) {
  const w = teamWhere(f);
  const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(s.teams).innerJoin(s.events, eq(s.events.id, s.teams.eventId)).where(w);
  const p = paging(n, f, o.all), dir = f.dir === 'desc' ? desc : asc, col = TEAM_SORTS[f.sort ?? ''] ?? s.events.name;
  const rows = await db().select({
    teamId: s.teams.id, team: s.teams.name, teamStatus: s.teams.status, topic: s.teams.topic, topicStatus: s.teams.topicStatus, award: s.teams.award,
    eventId: s.events.id, event: s.events.name, eventStatus: s.events.status, lead: lead.name,
    members: memberCount, memberNames, submitted: submittedCount, stages: stageCount,
  }).from(s.teams).innerJoin(s.events, eq(s.events.id, s.teams.eventId)).leftJoin(lead, eq(lead.id, s.teams.leadId))
    .where(w).orderBy(dir(col), asc(s.events.name), asc(s.teams.name), asc(s.teams.id)).limit(p.size).offset(p.offset);
  return { rows, total: n, page: p.page, pages: p.pages, size: p.size };
}

export async function queryMembers(f: ReportFilter, o: { all?: boolean } = {}) {
  const w = memberWhere(f);
  const base = () => db().select({ n: sql<number>`count(*)::int` }).from(s.teamMembers)
    .innerJoin(s.users, eq(s.users.id, s.teamMembers.userId)).innerJoin(s.teams, eq(s.teams.id, s.teamMembers.teamId)).innerJoin(s.events, eq(s.events.id, s.teams.eventId));
  const [{ n }] = await base().where(w);
  const p = paging(n, f, o.all), dir = f.dir === 'desc' ? desc : asc, col = MEMBER_SORTS[f.sort ?? ''] ?? s.users.name;
  const rows = await db().select({
    userId: s.users.id, name: s.users.name, email: s.users.email, code: s.users.participantCode, college: s.users.college, account: s.users.status,
    isLead, teamId: s.teams.id, team: s.teams.name, teamStatus: s.teams.status, topicStatus: s.teams.topicStatus,
    eventId: s.events.id, event: s.events.name, eventStatus: s.events.status, certificate: hasCert,
  }).from(s.teamMembers).innerJoin(s.users, eq(s.users.id, s.teamMembers.userId)).innerJoin(s.teams, eq(s.teams.id, s.teamMembers.teamId)).innerJoin(s.events, eq(s.events.id, s.teams.eventId))
    .where(w).orderBy(dir(col), asc(s.users.name), asc(s.teams.name), asc(s.users.id)).limit(p.size).offset(p.offset);
  return { rows, total: n, page: p.page, pages: p.pages, size: p.size };
}

/** Counts for the header tiles: how many teams and members match the filters (the view does not matter) */
export async function reportCounts(f: ReportFilter) {
  const [t, m] = await Promise.all([
    db().select({ n: sql<number>`count(*)::int` }).from(s.teams).innerJoin(s.events, eq(s.events.id, s.teams.eventId)).where(teamWhere(f)),
    db().select({ n: sql<number>`count(*)::int` }).from(s.teamMembers).innerJoin(s.users, eq(s.users.id, s.teamMembers.userId)).innerJoin(s.teams, eq(s.teams.id, s.teamMembers.teamId))
      .innerJoin(s.events, eq(s.events.id, s.teams.eventId)).where(memberWhere(f)),
  ]);
  return { teams: t[0].n, members: m[0].n };
}

export async function reportFacets() {
  const [events, colleges] = await Promise.all([
    db().select({ id: s.events.id, name: s.events.name }).from(s.events).orderBy(asc(s.events.name)),
    db().selectDistinct({ college: s.users.college }).from(s.teamMembers).innerJoin(s.users, eq(s.users.id, s.teamMembers.userId)).orderBy(asc(s.users.college)),
  ]);
  return { events, colleges: colleges.map(c => c.college).filter((c): c is string => !!c) };
}
