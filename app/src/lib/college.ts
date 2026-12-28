/* Faculty college dashboard: every student of one college across all published events, their teams and sessions.
   A user belongs to a college by users.college (the college name), as elsewhere in the system. */
import { and, asc, eq, gte, inArray, ne } from 'drizzle-orm';
import { db, schema as s } from '@/db';

export async function collegeOverview(college: string) {
  const students = await db().select({ id: s.users.id, name: s.users.name, email: s.users.email, status: s.users.status, code: s.users.participantCode, registeredAt: s.users.selfRegisteredAt, createdAt: s.users.createdAt })
    .from(s.users).where(and(eq(s.users.college, college), eq(s.users.role, 'participant'))).orderBy(asc(s.users.name));
  const ids = students.map(x => x.id);

  // Team memberships of those students in non-draft events
  const rows = ids.length ? await db().select({
    userId: s.teamMembers.userId, teamId: s.teams.id, team: s.teams.name, topic: s.teams.topic, topicStatus: s.teams.topicStatus, teamStatus: s.teams.status,
    award: s.teams.award, eventId: s.events.id, event: s.events.name, eventStatus: s.events.status,
  }).from(s.teamMembers).innerJoin(s.teams, eq(s.teams.id, s.teamMembers.teamId)).innerJoin(s.events, eq(s.events.id, s.teams.eventId))
    .where(and(inArray(s.teamMembers.userId, ids), ne(s.events.status, 'draft'))).orderBy(asc(s.events.name), asc(s.teams.name)) : [];

  // Events they are registered in even without a team yet
  const joined = ids.length ? await db().select({ userId: s.eventMembers.userId, eventId: s.events.id, event: s.events.name }).from(s.eventMembers)
    .innerJoin(s.events, eq(s.events.id, s.eventMembers.eventId))
    .where(and(inArray(s.eventMembers.userId, ids), eq(s.eventMembers.role, 'participant'), ne(s.events.status, 'draft'))) : [];

  const teamIds = [...new Set(rows.map(r => r.teamId))];
  const sessions = teamIds.length ? await db().select({
    id: s.sessionSlots.id, startsAt: s.sessionSlots.startsAt, endsAt: s.sessionSlots.endsAt, meetUrl: s.sessionSlots.meetUrl, teamId: s.sessionSlots.teamId,
    stage: s.stages.name, eventId: s.stages.eventId, judge: s.users.name,
  }).from(s.sessionSlots).innerJoin(s.stages, eq(s.stages.id, s.sessionSlots.stageId)).leftJoin(s.users, eq(s.users.id, s.sessionSlots.judgeId))
    .where(and(inArray(s.sessionSlots.teamId, teamIds), gte(s.sessionSlots.endsAt, new Date(Date.now() - 24 * 3600_000)))).orderBy(asc(s.sessionSlots.startsAt)) : [];

  // One row per team
  const teams = new Map<string, (typeof rows)[number] & { members: string[] }>();
  for (const r of rows) {
    const name = students.find(x => x.id === r.userId)?.name ?? '';
    const t = teams.get(r.teamId); if (t) t.members.push(name); else teams.set(r.teamId, { ...r, members: [name] });
  }
  return { students, rows, joined, teams: [...teams.values()], sessions };
}

const csvCell = (v: unknown) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : t; };

/** CSV of participation: one line per student and event (team or not) */
export async function collegeCsv(college: string) {
  const { students, rows, joined } = await collegeOverview(college);
  const lines = [['Student', 'Participant ID', 'Email', 'Email status', 'Event', 'Event status', 'Team', 'Topic', 'Topic status', 'Team status', 'Award']];
  for (const st of students) {
    const mine = rows.filter(r => r.userId === st.id);
    const extra = joined.filter(j => j.userId === st.id && !mine.some(m => m.eventId === j.eventId));
    const who = [st.name, st.code ?? '', st.email, accountLabel(st.status)];
    for (const r of mine) lines.push([...who, r.event, r.eventStatus, r.team, r.topic ?? '', r.topicStatus, r.teamStatus, r.award ?? '']);
    for (const j of extra) lines.push([...who, j.event, '', 'No team yet', '', '', '', '']);
    if (!mine.length && !extra.length) lines.push([...who, 'No events yet', '', '', '', '', '', '']);
  }
  return '\uFEFF' + lines.map(l => l.map(csvCell).join(',')).join('\r\n');
}

// How a student's account is described to a college
export const accountLabel = (status: string) => (status === 'unverified' ? 'Waiting for email confirmation' : status === 'disabled' ? 'Disabled' : status === 'invited' ? 'Invited' : 'Email confirmed');

/** The students of a college, one line each, for the college to check: used by the "Send the list" email */
export async function collegeStudentsCsv(college: string): Promise<{ text: string; count: number }> {
  const { students, rows, joined } = await collegeOverview(college);
  const ist = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
  const lines = [['Participant ID', 'Name', 'Email', 'Email status', 'Registered through the college link', 'Registered on', 'Events']];
  for (const st of students) {
    const events = new Set([...rows.filter(r => r.userId === st.id).map(r => r.event), ...joined.filter(j => j.userId === st.id).map(j => j.event)]);
    lines.push([st.code ?? '', st.name, st.email, accountLabel(st.status), st.registeredAt ? 'Yes' : 'No', ist.format(st.registeredAt ?? st.createdAt), String(events.size)]);
  }
  return { text: '\uFEFF' + lines.map(l => l.map(csvCell).join(',')).join('\r\n') + '\r\n', count: students.length };
}