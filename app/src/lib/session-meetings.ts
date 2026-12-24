/* The Microsoft Teams meeting of a session slot (a judge's booked slot with a team given to it).
   One place creates it, so the same rules hold wherever it is called from:
     - right after the organiser gives a team a judge's slot (the link is ready at once),
     - the "Create Teams meeting" button (a retry, or a slot that has none),
     - the daily job (a retry when Microsoft was unavailable at the time).
   A slot gets one meeting. If the team changes, the old meeting is deleted and a new one is made for the new team. */
import { randomUUID } from 'node:crypto';
import { after } from 'next/server';
import { and, asc, eq, gt, isNotNull, isNull, lt } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { createTeamsMeeting, deleteTeamsMeeting } from '@/lib/graph';
import { membersOfTeam, notify } from '@/lib/compete';
import { notifyMeetingCreated } from '@/lib/notify';

export type EnsureResult = { ok: true; created: boolean; joinUrl: string } | { ok: false; skipped?: boolean; error: string };

const audit = (action: string, object: string, note: string, eventId: string) =>
  db().insert(s.auditLog).values({ id: `a-${randomUUID()}`, actorId: null, action, object, note: note.slice(0, 500), eventId }).catch(() => null);

/** Make sure the slot has a Teams meeting. Safe to call twice: the second call finds the first one's meeting. Never throws. */
export async function ensureMeeting(slotId: string): Promise<EnsureResult> {
  try {
    const [row] = await db().select({ slot: s.sessionSlots, eventId: s.stages.eventId }).from(s.sessionSlots)
      .innerJoin(s.stages, eq(s.stages.id, s.sessionSlots.stageId)).where(eq(s.sessionSlots.id, slotId)).limit(1);
    if (!row) return { ok: false, error: 'Slot not found.' };
    const { slot, eventId } = row;
    if (slot.meetUrl) return { ok: true, created: false, joinUrl: slot.meetUrl };
    if (!slot.teamId || !slot.judgeId) return { ok: false, error: 'Give a team to a booked slot first.' };
    if (slot.endsAt.getTime() < Date.now()) return { ok: false, error: 'This session is already over.' };

    const [[ev], [team], [judge]] = await Promise.all([
      db().select({ name: s.events.name }).from(s.events).where(eq(s.events.id, eventId)).limit(1),
      db().select({ name: s.teams.name }).from(s.teams).where(eq(s.teams.id, slot.teamId)).limit(1),
      db().select({ name: s.users.name }).from(s.users).where(eq(s.users.id, slot.judgeId)).limit(1),
    ]);
    const meeting = await createTeamsMeeting({ subject: `${ev?.name ?? 'Session'}: ${team?.name ?? 'team'} with ${judge?.name ?? 'judge'}`, start: slot.startsAt, end: slot.endsAt });
    if (!meeting.ok) {
      await audit('Teams meeting not created', team?.name ?? slotId, meeting.error, eventId);
      return { ok: false, skipped: meeting.skipped, error: meeting.error };
    }
    // Only one caller may keep a meeting for this slot; a second one (a double click, or the daily job at the same time) cleans up its own
    const claimed = await db().update(s.sessionSlots).set({ meetUrl: meeting.joinUrl, graphEventId: meeting.eventId })
      .where(and(eq(s.sessionSlots.id, slotId), isNull(s.sessionSlots.meetUrl), eq(s.sessionSlots.teamId, slot.teamId))).returning({ id: s.sessionSlots.id });
    if (!claimed.length) {
      if (meeting.eventId) await deleteTeamsMeeting(meeting.eventId);
      const [cur] = await db().select({ url: s.sessionSlots.meetUrl }).from(s.sessionSlots).where(eq(s.sessionSlots.id, slotId)).limit(1);
      return cur?.url ? { ok: true, created: false, joinUrl: cur.url } : { ok: false, error: 'The slot changed while the meeting was being created. Try again.' };
    }
    const members = await membersOfTeam(slot.teamId);
    await audit('Created Teams meeting', team?.name ?? slotId, meeting.joinUrl, eventId);
    after(() => notify([...members.map(m => m.id), slot.judgeId!], 'Your Microsoft Teams link is ready', `${ev?.name ?? ''} · ${team?.name ?? ''}`, `/events/${eventId}/sessions`, eventId));
    after(() => notifyMeetingCreated(eventId, slotId));   // the join link and a calendar file, by email, to the team and the judge
    return { ok: true, created: true, joinUrl: meeting.joinUrl };
  } catch (e) {
    console.error('[session-meetings] ensureMeeting failed:', e);
    return { ok: false, error: 'The meeting could not be created. Try again.' };
  }
}

/** The team of a slot changed (or was removed): the old team's link must stop working */
export async function dropMeeting(graphMeetingId: string | null | undefined) {
  if (graphMeetingId) await deleteTeamsMeeting(graphMeetingId);
}

/** Daily job: slots that are ready for a meeting but have none (Microsoft was unavailable, or the team was given before this was automatic) */
export async function ensureDueMeetings(limit = 5) {
  const now = new Date(), until = new Date(now.getTime() + 14 * 86400_000);
  const due = await db().select({ id: s.sessionSlots.id }).from(s.sessionSlots)
    .where(and(isNotNull(s.sessionSlots.judgeId), isNotNull(s.sessionSlots.teamId), isNull(s.sessionSlots.meetUrl), gt(s.sessionSlots.endsAt, now), lt(s.sessionSlots.startsAt, until)))
    .orderBy(asc(s.sessionSlots.startsAt)).limit(limit);
  const out: Record<string, string> = {};
  for (const d of due) { const r = await ensureMeeting(d.id); out[d.id] = r.ok ? (r.created ? 'created' : 'already') : `error: ${r.error.slice(0, 80)}`; }
  return out;
}
