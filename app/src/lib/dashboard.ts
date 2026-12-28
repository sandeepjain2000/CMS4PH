/* Numbers for the organiser's home dashboard. One query for the counts, one for the latest activity.
   Archived events are left out of every number. */
import { sql } from 'drizzle-orm';
import { db } from '@/db';
import { pendingCount } from '@/lib/forum';

export type Kpis = {
  eventsLive: number; eventsDraft: number; eventsDone: number; teams: number; teamsActive: number; students: number; colleges: number; judges: number;
  sessionsWeek: number; sessionsNoLink: number; certificates: number; invited: number; unverifiedStudents: number; unverifiedFaculty: number; topicsWaiting: number; forumWaiting: number;
};

export async function loadKpis(): Promise<Kpis> {
  const live = sql`e.archived_at is null`;
  const res = await db().execute<Record<string, number>>(sql`select
    (select count(*)::int from cms.events e where ${live} and e.status = 'live') as "eventsLive",
    (select count(*)::int from cms.events e where ${live} and e.status = 'draft') as "eventsDraft",
    (select count(*)::int from cms.events e where ${live} and e.status in ('evaluation_closed', 'disclosed')) as "eventsDone",
    (select count(*)::int from cms.teams t join cms.events e on e.id = t.event_id where ${live}) as "teams",
    (select count(*)::int from cms.teams t join cms.events e on e.id = t.event_id where ${live} and t.status = 'active') as "teamsActive",
    (select count(distinct m.user_id)::int from cms.event_members m join cms.events e on e.id = m.event_id where ${live} and m.role = 'participant') as "students",
    (select count(distinct us.college)::int from cms.event_members m join cms.events e on e.id = m.event_id join cms.users us on us.id = m.user_id where ${live} and m.role = 'participant' and us.college is not null) as "colleges",
    (select count(*)::int from cms.users where role = 'judge' and status <> 'disabled') as "judges",
    (select count(*)::int from cms.session_slots sl join cms.stages st on st.id = sl.stage_id join cms.events e on e.id = st.event_id
       where ${live} and st.deleted_at is null and sl.team_id is not null and sl.starts_at between now() and now() + interval '7 days') as "sessionsWeek",
    (select count(*)::int from cms.session_slots sl join cms.stages st on st.id = sl.stage_id join cms.events e on e.id = st.event_id
       where ${live} and st.deleted_at is null and sl.team_id is not null and sl.judge_id is not null and sl.meet_url is null and sl.starts_at > now()) as "sessionsNoLink",
    (select count(*)::int from cms.certificates c join cms.events e on e.id = c.event_id where ${live}) as "certificates",
    (select count(*)::int from cms.users where status = 'invited') as "invited",
    (select count(*)::int from cms.users where status = 'unverified' and self_registered_at < now() - interval '2 days') as "unverifiedStudents",
    (select count(*)::int from cms.users where role = 'faculty' and status <> 'disabled' and college is not null and affiliation_verified_at is null) as "unverifiedFaculty",
    (select count(*)::int from cms.teams t join cms.events e on e.id = t.event_id where ${live} and t.status = 'active' and t.topic is not null and t.topic_status = 'pending') as "topicsWaiting"`);
  const r = res.rows[0] ?? {};
  const n = (k: string) => Number(r[k] ?? 0);
  return {
    eventsLive: n('eventsLive'), eventsDraft: n('eventsDraft'), eventsDone: n('eventsDone'), teams: n('teams'), teamsActive: n('teamsActive'), students: n('students'),
    colleges: n('colleges'), judges: n('judges'), sessionsWeek: n('sessionsWeek'), sessionsNoLink: n('sessionsNoLink'), certificates: n('certificates'),
    invited: n('invited'), unverifiedStudents: n('unverifiedStudents'), unverifiedFaculty: n('unverifiedFaculty'), topicsWaiting: n('topicsWaiting'), forumWaiting: await pendingCount(),
  };
}

// The latest things people did, without the automatic email log lines
export async function recentActivity(limit = 8) {
  const res = await db().execute<{ at: Date | string; actor: string | null; action: string; object: string; eventId: string | null }>(sql`
    select a.created_at as at, u.name as actor, a.action, a.object, a.event_id as "eventId"
    from cms.audit_log a left join cms.users u on u.id = a.actor_id
    where a.action not in ('Email sent', 'Email not sent', 'Signed in', 'Signed out', 'Sign-in failed')
    order by a.created_at desc limit ${limit}`);
  return res.rows.map(r => ({ ...r, at: new Date(r.at) }));
}
