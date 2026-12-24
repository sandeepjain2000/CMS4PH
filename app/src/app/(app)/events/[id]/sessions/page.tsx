import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor, membersOf, stagesOf } from '@/lib/events';
import { isTeamsConfigured, teamsOrganizer } from '@/lib/graph';
import { myTeams, slotsOf, teamWithMembers, windowOf } from '@/lib/compete';
import { bookSlot, openBooking, setRecording, unbookSlot } from '@/app/(app)/events/compete-actions';
import { AssignTeamForm, FetchRecordingButton, MeetButton, SessionWindowForm } from '@/components/compete-forms';
import { fmt } from '@/lib/format';
import { Empty } from '@/app/(app)/forum/ui';

export default async function SessionsPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const org = canManageEvents(u);
  const live = (await stagesOf(id)).filter(st => st.sessions === 'live');

  /* A participant sees only their own team's sessions and the Teams link. Other teams' slots and the judges' bookings stay private. */
  if (!org && !found.roles.includes('judge')) {
    if (!found.roles.includes('participant')) redirect(`/events/${id}`);
    const myIds = new Set((await myTeams(id, u.id)).map(t => t.id));
    const judgeNames = await membersOf(id, ['judge']);
    const mine = myIds.size ? (await Promise.all(live.map(async st => ({ st, slots: (await slotsOf(st.id)).filter(sl => sl.teamId && myIds.has(sl.teamId)) })))).filter(x => x.slots.length) : [];
    return (
      <>
        <div className="ph"><div><h1>Your sessions</h1><p>{myIds.size ? 'The time with your judge and the Microsoft Teams link, for your team.' : 'You are not on a team in this event.'}</p></div></div>
        {!mine.length && <Empty title="No session for your team yet" desc="When a judge's slot is given to your team, the time and the Microsoft Teams link appear here, and you get them by email." />}
        {mine.map(({ st, slots }) => (
          <section key={st.id} className="card mt3" aria-labelledby={`h-${st.id}`}>
            <h2 className="h3" id={`h-${st.id}`}>{st.name}</h2>
            <div className="tbl mt2"><table className="t">
              <thead><tr><th scope="col">When (IST)</th><th scope="col">Judge</th><th scope="col">Microsoft Teams</th></tr></thead>
              <tbody>{slots.map(sl => {
                const over = sl.endsAt.getTime() < Date.now();
                return (
                  <tr key={sl.id}>
                    <td className="xs"><b>{fmt(sl.startsAt)}</b><div className="sub">to {fmt(sl.endsAt)}</div></td>
                    <td className="xs">{judgeNames.find(j => j.id === sl.judgeId)?.name ?? '—'}</td>
                    <td className="xs">{sl.meetUrl
                      ? (over ? <span className="muted">Session over</span> : <a className="btn p sm" href={sl.meetUrl} target="_blank" rel="noreferrer">Join Teams meeting</a>)
                      : <span className="muted">The link is being prepared. It will appear here and be emailed to you.</span>}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          </section>
        ))}
        {mine.length > 0 && <p className="xs muted mt3">Open the link at the start time. The meeting is recorded.</p>}
      </>
    );
  }

  const teams = await teamWithMembers(id);
  const judges = await membersOf(id, ['judge']);
  const teamsOn = isTeamsConfigured();
  if (!live.length) return <Empty title="No live sessions" desc='Set a stage to “Live on Microsoft Teams” to open booking.' />;
  return (
    <>
      <div className="ph"><div><h1>Sessions</h1>
        <p>Judges book slots. The organiser gives each booked slot to a team, then the system creates a Microsoft Teams meeting and calendar invite.</p></div></div>
      <div className={'alert ' + (teamsOn ? 'ok' : 'warn') + ' xs'} style={{ marginBottom: 12 }}>
        <span className="ico">{teamsOn ? '✓' : '!'}</span>
        <div>{teamsOn ? `Microsoft Teams is configured. Meetings belong to ${teamsOrganizer()}, are recorded automatically, and the join link is emailed to the team and the judge. Recordings are copied here the day after a session. If a create fails, the reason shows under the button.` : 'Microsoft Teams is not set up yet, so meetings cannot be created. An admin can check Admin → Integrations.'}</div>
      </div>
      {await Promise.all(live.map(async st => {
        const win = await windowOf(st.id);
        const slots = await slotsOf(st.id);
        return (
          <section key={st.id} className="mt4">
            <h2 className="h3">{st.name}</h2>
            <p className="xs">{st.instructions}</p>
            {org && !win && <div className="mt3"><SessionWindowForm eventId={id} stageId={st.id} /></div>}
            {org && win && !win.bookingOpen && (
              <form action={openBooking} className="mt2"><input type="hidden" name="eventId" value={id} /><input type="hidden" name="stageId" value={st.id} /><button className="btn p sm">Open booking for judges</button></form>
            )}
            {slots.length ? (
              <div className="tbl mt3"><table className="t">
                <thead><tr><th>Time (IST)</th><th>Judge</th><th>Team</th><th>Microsoft Teams</th><th>Recording</th></tr></thead>
                <tbody>{slots.map(sl => {
                  const past = sl.endsAt.getTime() < Date.now();
                  const judge = judges.find(j => j.id === sl.judgeId);
                  const team = teams.find(t => t.id === sl.teamId);
                  return (
                    <tr key={sl.id}>
                      <td className="xs"><b>{fmt(sl.startsAt)}</b><div className="sub">{fmt(sl.endsAt)}</div></td>
                      <td className="xs">{judge ? judge.name : (win?.bookingOpen && u.role === 'judge' && !sl.judgeId && !past
                        ? <form action={bookSlot}><input type="hidden" name="eventId" value={id} /><input type="hidden" name="slotId" value={sl.id} /><button className="btn p sm">Book</button></form>
                        : <span className="muted">Open</span>)}
                        {sl.judgeId && !sl.teamId && (org || sl.judgeId === u.id) && !past && (
                          <form action={unbookSlot}><input type="hidden" name="eventId" value={id} /><input type="hidden" name="slotId" value={sl.id} /><button className="ulink xs">Release</button></form>
                        )}
                      </td>
                      <td>{org && sl.judgeId
                        ? <AssignTeamForm eventId={id} slotId={sl.id} teamId={sl.teamId} teams={teams.filter(t => t.status === 'active' || t.status === 'overdue' || t.id === sl.teamId)} />
                        : (team?.name ?? <span className="muted">—</span>)}</td>
                      <td className="xs">{sl.meetUrl ? <a className="ulink" href={sl.meetUrl} target="_blank" rel="noreferrer">Join Teams</a>
                        : org && sl.teamId && !past ? <MeetButton eventId={id} slotId={sl.id} /> : <span className="muted">—</span>}</td>
                      <td className="xs">{sl.recordingUrl ? <a className="ulink" href={sl.recordingUrl} target="_blank" rel="noreferrer">Open</a>
                        : org && past && sl.teamId ? <>
                          {sl.graphEventId && <FetchRecordingButton eventId={id} slotId={sl.id} />}
                          <form action={setRecording} className="mt1"><input type="hidden" name="eventId" value={id} /><input type="hidden" name="slotId" value={sl.id} /><label className="sr-only" htmlFor={`rec-${sl.id}`}>Recording URL</label><input className="in sm" id={`rec-${sl.id}`} name="recordingUrl" placeholder="Or paste a recording URL" /><button className="btn o sm">Save</button></form>
                        </>
                        : <span className="muted">{past ? 'After the session' : '—'}</span>}</td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            ) : <p className="xs muted mt2">No slots yet.</p>}
          </section>
        );
      }))}
    </>
  );
}
