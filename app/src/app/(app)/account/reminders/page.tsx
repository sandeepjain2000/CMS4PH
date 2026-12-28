import { redirect } from 'next/navigation';
import { and, asc, eq, gt, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { getOffsets, labelOffset, MAX_REMINDERS, splitOffset } from '@/lib/reminders';
import { getSetting } from '@/lib/settings';
import { fmt } from '@/lib/format';
import { ReminderForm } from '@/components/reminder-form';

export const metadata = { title: 'Session reminders' };

export default async function RemindersPage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'events.manage')) redirect('/');
  const offsets = await getOffsets();
  const timerAt = await getSetting('precise_timer_at');
  const timerOn = !!timerAt && Date.now() - new Date(timerAt).getTime() < 15 * 60_000;
  const rows = Array.from({ length: MAX_REMINDERS }, (_, i) => {
    const o = offsets[offsets.length - 1 - i];   // longest first reads naturally: 1 day, 4 hours, 30 minutes
    if (o === undefined) return { value: '', unit: 'hours' };
    const x = splitOffset(o);
    return { value: String(x.value), unit: x.unit };
  });
  const now = new Date(), horizon = new Date(now.getTime() + 7 * 86400_000);
  const upcoming = offsets.length ? await db().select({
    id: s.sessionSlots.id, startsAt: s.sessionSlots.startsAt, teamId: s.sessionSlots.teamId, team: s.teams.name, judge: s.users.name, event: s.events.name,
  }).from(s.sessionSlots).innerJoin(s.stages, eq(s.stages.id, s.sessionSlots.stageId)).innerJoin(s.events, eq(s.events.id, s.stages.eventId))
    .leftJoin(s.teams, eq(s.teams.id, s.sessionSlots.teamId)).leftJoin(s.users, eq(s.users.id, s.sessionSlots.judgeId))
    .where(and(isNotNull(s.sessionSlots.judgeId), gt(s.sessionSlots.startsAt, now), lte(s.sessionSlots.startsAt, horizon),
      inArray(s.events.status, ['live', 'participation_closed']), isNull(s.events.archivedAt), isNull(s.stages.deletedAt)))
    .orderBy(asc(s.sessionSlots.startsAt)).limit(10) : [];
  const sentRows = upcoming.length ? await db().select().from(s.sessionReminderLog).where(inArray(s.sessionReminderLog.slotId, upcoming.map(x => x.id))) : [];

  return (
    <>
      <div className="ph"><div><h1>Session reminders</h1>
        <p>When judges and teams get an email before a session. Add up to {MAX_REMINDERS} times, for example 1 day, 4 hours and 30 minutes before.</p></div></div>
      {!timerOn && <div className="alert warn xs" role="status" style={{ marginBottom: 12 }}><span className="ico">!</span><div><b>The 5-minute timer is not running yet.</b> Until it is switched on, judges and teams get one reminder about a day before each session, from the daily job. The times below start to apply as soon as the timer runs.</div></div>}
      <div className="split">
        <section className="card" aria-labelledby="h-times" style={{ minWidth: 0 }}>
          <h2 className="h3" id="h-times">Reminder times</h2>
          <div className="mt2"><ReminderForm key={offsets.join(',')} rows={rows} /></div>
        </section>
        <aside className="col g4" style={{ minWidth: 0 }}>
          <section className="card" aria-labelledby="h-who">
            <h2 className="h3" id="h-who">Who gets them</h2>
            <ul className="xs mt1" style={{ paddingLeft: 18, margin: 0 }}>
              <li>The <b>judge</b> of every slot a judge has booked, even before a team is assigned.</li>
              <li>The <b>team members</b> once a team is assigned to the slot. A team given the slot later gets its own reminders.</li>
              <li>Only for live events and events closed for participants. Archived events are left out.</li>
              <li>Each reminder goes out once. A reminder whose time passed more than an hour ago (a slot booked late) is skipped.</li>
              <li>The email carries the Teams link, the judge and the team. Reminders are checked every 5 minutes, so one can arrive a few minutes after its time.</li>
            </ul>
          </section>
        </aside>
      </div>

      <h2 className="h3 mt4">Coming up in the next 7 days</h2>
      {offsets.length === 0 ? <p className="xs muted mt1">Reminders are switched off.</p> : upcoming.length ? (
        <div className="tbl mt2"><div className="tscroll"><table className="t">
          <thead><tr><th scope="col">Session (IST)</th><th scope="col">Event</th><th scope="col">Judge and team</th><th scope="col">Reminders</th></tr></thead>
          <tbody>{upcoming.map(x => (
            <tr key={x.id}>
              <td className="xs"><b>{fmt(x.startsAt)}</b></td>
              <td className="xs">{x.event}</td>
              <td className="xs">{x.judge}<div className="sub">{x.team ? `Team ${x.team}` : 'No team yet: only the judge is reminded'}</div></td>
              <td className="xs">{[...offsets].reverse().map(o => {
                const at = new Date(x.startsAt.getTime() - o * 60_000);
                const sent = sentRows.some(r => r.slotId === x.id && r.offsetMinutes === o);
                return <div key={o}>{labelOffset(o)} before: {sent ? <span className="badge s-ok">Done</span> : at <= now ? <span className="muted">Passed</span> : <>{fmt(at)}</>}</div>;
              })}</td>
            </tr>))}
          </tbody>
        </table></div></div>
      ) : <p className="xs muted mt1">No judge has booked a session in the next 7 days.</p>}
    </>
  );
}
