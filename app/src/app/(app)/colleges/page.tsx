import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { collegesAll, TOPIC_LABEL, TEAM_BADGE } from '@/lib/compete';
import { collegeOverview } from '@/lib/college';
import { STATUS_BADGE, STATUS_LABEL } from '@/lib/events';
import { verifyCollege } from '@/app/(app)/events/compete-actions';
import { fmt } from '@/lib/format';
import { Empty } from '@/app/(app)/forum/ui';

export const metadata = { title: 'My college' };

// Faculty: one home for their college across every event. Organisers and admins see the college addresses.
export default async function FacultyCollegesPage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (u.role !== 'faculty' && u.role !== 'organiser' && u.role !== 'admin') redirect('/');
  const rows = await collegesAll();
  const mine = u.college ? rows.filter(c => c.name === u.college) : rows;
  const faculty = u.role === 'faculty' && !!u.college;
  const verified = !!u.affiliationVerifiedAt;
  const o = faculty ? await collegeOverview(u.college!) : null;
  const now = Date.now();

  return (
    <>
      <div className="ph"><div><h1>{faculty ? u.college : 'College addresses'}</h1>
        <p>{faculty ? 'Your students, their teams and sessions across every event, in one place.' : 'Confirm the address used for venues and certificates.'}</p></div>
        {faculty && verified && <a className="btn o" href="/api/college/export">Export participation (CSV)</a>}
      </div>

      {faculty && (
        <div className={'alert ' + (verified ? 'ok' : 'warn') + ' xs'} style={{ marginBottom: 12 }}>
          <span className="ico">{verified ? '✓' : '!'}</span>
          <div>{verified ? `Your affiliation with ${u.college} was verified ${fmt(u.affiliationVerifiedAt!)}.`
            : `Your affiliation with ${u.college} is not verified yet. Until the organiser verifies it, student emails and the export stay hidden.`}</div>
        </div>
      )}

      {o && <>
        <section className="cards mt2" aria-label="Summary">
          <div className="card"><div className="b tnum">{o.students.length}</div><p className="xs muted">Students from your college{o.students.some(x => x.status === 'unverified') ? ` (${o.students.filter(x => x.status === 'unverified').length} not confirmed)` : ''}</p></div>
          <div className="card"><div className="b tnum">{o.teams.length}</div><p className="xs muted">Teams in published events</p></div>
          <div className="card"><div className="b tnum">{o.sessions.filter(x => x.startsAt.getTime() > now).length}</div><p className="xs muted">Upcoming sessions</p></div>
        </section>

        <section className="mt4" aria-labelledby="h-sessions">
          <h2 className="h3" id="h-sessions">Sessions</h2>
          {o.sessions.length ? <div className="tbl mt2"><table className="t">
            <thead><tr><th scope="col">When (IST)</th><th scope="col">Team</th><th scope="col">Event and stage</th><th scope="col">Judge</th><th scope="col">Microsoft Teams</th></tr></thead>
            <tbody>{o.sessions.map(x => {
              const t = o.teams.find(t => t.teamId === x.teamId);
              return <tr key={x.id}>
                <td className="xs"><b>{fmt(x.startsAt)}</b><div className="sub">to {fmt(x.endsAt)}</div></td>
                <td className="xs">{t?.team}</td>
                <td className="xs"><Link className="ulink" href={`/events/${x.eventId}`}>{t?.event}</Link><div className="sub">{x.stage}</div></td>
                <td className="xs">{x.judge ?? '—'}</td>
                <td className="xs">{x.meetUrl ? <a className="ulink" href={x.meetUrl} target="_blank" rel="noreferrer">Join</a> : <span className="muted">Not created yet</span>}</td>
              </tr>;
            })}</tbody></table></div> : <p className="xs muted mt1">No sessions booked for your college’s teams.</p>}
        </section>

        <section className="mt4" aria-labelledby="h-teams">
          <h2 className="h3" id="h-teams">Teams</h2>
          {o.teams.length ? <div className="tbl mt2"><table className="t">
            <thead><tr><th scope="col">Team</th><th scope="col">Event</th><th scope="col">Topic</th><th scope="col">Status</th></tr></thead>
            <tbody>{o.teams.map(t => <tr key={t.teamId}>
              <td className="xs"><b>{t.team}</b><div className="sub">{t.members.join(', ')}</div></td>
              <td className="xs"><Link className="ulink" href={`/events/${t.eventId}`}>{t.event}</Link><div className="sub"><span className={'badge ' + STATUS_BADGE[t.eventStatus]}>{STATUS_LABEL[t.eventStatus]}</span></div></td>
              <td className="xs">{t.topic ?? <span className="muted">No topic</span>}<div className="sub">{TOPIC_LABEL[t.topicStatus]}</div></td>
              <td className="xs"><span className={'badge ' + TEAM_BADGE[t.teamStatus]}>{t.teamStatus}</span>{t.award && <div className="sub">{t.award}</div>}</td>
            </tr>)}</tbody></table></div> : <p className="xs muted mt1">None of your students is on a team in a published event yet.</p>}
        </section>

        <section className="mt4" aria-labelledby="h-students">
          <h2 className="h3" id="h-students">Students</h2>
          {o.students.length ? <div className="tbl mt2"><table className="t">
            <thead><tr><th scope="col">Student</th><th scope="col">Events</th></tr></thead>
            <tbody>{o.students.map(st => {
              const ev = [...new Set([...o.rows.filter(r => r.userId === st.id).map(r => `${r.event} (${r.team})`), ...o.joined.filter(j => j.userId === st.id && !o.rows.some(r => r.userId === st.id && r.eventId === j.eventId)).map(j => `${j.event} (no team yet)`)])];
              return <tr key={st.id}>
                <td className="xs"><b>{st.name}</b><div className="sub"><code>{st.code}</code>{verified && <> · {st.email}</>}</div>{st.status === 'unverified' && <div className="sub"><span className="badge s-warn">Email not confirmed yet</span></div>}{st.status === 'disabled' && <div className="sub">Account disabled</div>}{st.registeredAt && <div className="sub">Registered through your college link {fmt(st.registeredAt)}</div>}</td>
                <td className="xs">{ev.length ? ev.join(' · ') : <span className="muted">No events yet</span>}</td>
              </tr>;
            })}</tbody></table></div> : <Empty title="No students yet" desc="Students appear here once their accounts carry your college." />}
        </section>
      </>}

      <h2 className="h3 mt4">{faculty ? 'College address' : 'Colleges'}</h2>
      {mine.map(c => (
        <section key={c.id} className="card mt3">
          <h3 className="h3">{c.name}</h3>
          <p className="xs mt1">{c.address}<br />{[c.city, c.state, c.pin].filter(Boolean).join(', ')}</p>
          {c.maps && <p className="xs mt1"><a className="ulink" href={c.maps} target="_blank" rel="noreferrer">Maps</a></p>}
          <p className="xs muted mt1">{c.verifiedAt ? `Address verified ${fmt(c.verifiedAt)}` : 'Address not verified yet.'}</p>
          {u.role === 'faculty' && u.college === c.name && (
            <form action={verifyCollege} className="mt2"><input type="hidden" name="id" value={c.id} /><button className="btn p sm">Confirm this address</button></form>
          )}
        </section>
      ))}
    </>
  );
}
