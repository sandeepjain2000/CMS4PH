import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { CopyLink, RowAction } from '@/components/college-admin';
import { IconPencil } from '@/components/icons';
import { joinState, joinUrl } from '@/lib/college-join';
import { fmt } from '@/lib/format';
import { disableCollege, enableCollege, extendJoin, newJoinLink, sendLink, sendList, toggleJoin } from '../../college-actions';
import { startProxy } from '@/app/proxy-actions';

export const metadata = { title: 'College' };

const HISTORY = ['Added college', 'Edited college', 'Uploaded colleges', 'Replaced college email', 'Disabled college', 'Enabled college', 'Sent registration link', 'Sent student list to college',
  'Switched registration link on', 'Switched registration link off', 'Extended registration link', 'Made a new registration link'];

export default async function CollegePage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'users.manage') && !can(u, 'system.settings')) redirect('/');
  const { id } = await params;
  const [c] = await db().select().from(s.colleges).where(eq(s.colleges.id, id)).limit(1);
  if (!c) notFound();
  const off = !!c.disabledAt, st = joinState(c);
  const [stu, replacedBy, replaces, by, history] = await Promise.all([
    db().execute<{ students: number; registered: number; waiting: number }>(sql`
      select count(*)::int as students, count(*) filter (where self_registered_at is not null)::int as registered, count(*) filter (where status = 'unverified')::int as waiting
      from cms.users where role = 'participant' and college = ${c.name}`),
    c.replacedBy ? db().select({ id: s.colleges.id, email: s.colleges.contactEmail }).from(s.colleges).where(eq(s.colleges.id, c.replacedBy)).limit(1) : Promise.resolve([]),
    db().select({ id: s.colleges.id, email: s.colleges.contactEmail }).from(s.colleges).where(eq(s.colleges.replacedBy, c.id)).limit(1),
    c.disabledBy ? db().select({ name: s.users.name }).from(s.users).where(eq(s.users.id, c.disabledBy)).limit(1) : Promise.resolve([]),
    db().select({ at: s.auditLog.at, action: s.auditLog.action, note: s.auditLog.note, who: s.users.name }).from(s.auditLog).leftJoin(s.users, eq(s.users.id, s.auditLog.actorId))
      .where(and(eq(s.auditLog.object, c.name), inArray(s.auditLog.action, HISTORY))).orderBy(desc(s.auditLog.at)).limit(12),
  ]);
  const n = stu.rows[0] ?? { students: 0, registered: 0, waiting: 0 };
  const faculty = await db().select({ id: s.users.id, name: s.users.name, email: s.users.email, status: s.users.status, verified: s.users.affiliationVerifiedAt, last: s.users.lastSignInAt })
    .from(s.users).where(and(eq(s.users.role, 'faculty'), eq(s.users.college, c.name))).orderBy(s.users.name);
  const mayProxy = can(u, 'users.proxy');

  return (
    <>
      <nav className="crumb xs page-crumb" aria-label="Breadcrumb"><Link href="/admin/colleges">Colleges</Link> › <b>{c.name}</b></nav>
      <div className="ph">
        <div><h1>{c.name}</h1>
          <p>{c.contactName ? <>{c.contactName} · </> : null}{c.contactEmail ?? 'No contact email yet'}</p></div>
        <div className="row" style={{ gap: 8 }}>
          {off ? <span className="badge s-fail">Disabled</span> : st === 'ok' ? <span className="badge s-ok">Link on</span> : st === 'off' ? <span className="badge s-pend">Link off</span> : <span className="badge s-warn">Link expired</span>}
          {!off && <Link className="btn o" href={`/admin/colleges/${c.id}/edit`}><IconPencil /> <span style={{ marginLeft: 6 }}>Edit</span></Link>}
        </div>
      </div>

      {off && (
        <div className="alert warn xs" role="status" style={{ marginBottom: 12 }}><span className="ico">!</span>
          <div>This record is disabled{c.disabledAt ? ` since ${fmt(c.disabledAt)}` : ''}{by[0] ? ` by ${by[0].name}` : ''}. {c.disabledReason}. It is kept, but its link does not work and it gets no emails.
            {replacedBy[0] && <> The record that took over: <Link className="ulink" href={`/admin/colleges/${replacedBy[0].id}`}>{replacedBy[0].email}</Link>.</>}</div></div>
      )}
      {replaces[0] && <div className="alert info xs" role="status" style={{ marginBottom: 12 }}><span className="ico">i</span><div>This record replaced an earlier one that had the email {replaces[0].email}. <Link className="ulink" href={`/admin/colleges/${replaces[0].id}`}>See the disabled record</Link>.</div></div>}

      <div className="split">
        <div className="col g4" style={{ minWidth: 0 }}>
          <section className="card" aria-labelledby="h-details">
            <h2 className="h3" id="h-details">Details</h2>
            <dl className="kv mt2">
              <dt>College name</dt><dd><b>{c.name}</b>{c.shortName && <> ({c.shortName})</>}</dd>
              <dt>Contact person</dt><dd>{c.contactName ?? <span className="muted">Not set</span>}</dd>
              <dt>Contact email</dt><dd>{c.contactEmail ?? <span className="muted">Not set</span>} <span className="badge s-pend">Cannot be changed</span></dd>
              <dt>Address</dt><dd>{c.address ?? <span className="muted">Not set</span>}</dd>
              <dt>City, state, PIN</dt><dd>{[c.city, c.state, c.pin].filter(Boolean).join(', ') || <span className="muted">Not set</span>}</dd>
              <dt>Maps</dt><dd>{c.maps ? <a className="ulink" href={c.maps} target="_blank" rel="noreferrer">Open in Google Maps ↗</a> : <span className="muted">Not set</span>}</dd>
              <dt>Notes</dt><dd style={{ whiteSpace: 'pre-line' }}>{c.guides ?? <span className="muted">None</span>}</dd>
              <dt>Address verified</dt><dd>{c.verifiedAt ? fmt(c.verifiedAt) : <span className="muted">Not yet</span>}</dd>
            </dl>
          </section>

          <section className="card" aria-labelledby="h-history">
            <h2 className="h3" id="h-history">Recent activity</h2>
            {history.length ? <ul className="xs mt2" style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>{history.map((h, i) => (
              <li key={i} style={{ marginBottom: 6 }}><b>{h.action}</b>{h.note ? ` · ${h.note}` : ''}<div className="muted">{fmt(h.at)}{h.who ? ` · ${h.who}` : ''}</div></li>))}</ul>
              : <p className="xs muted mt1">Nothing recorded yet.</p>}
          </section>
        </div>

        <aside className="col g4" style={{ minWidth: 0 }}>
          <section className="card" aria-labelledby="h-link">
            <h2 className="h3" id="h-link">Student registration link</h2>
            {off ? <p className="xs muted mt1">A disabled record has no working link.</p> : <>
              <p className="xs mt1">{st === 'ok' ? 'Active' : st === 'off' ? 'Switched off' : 'Expired'}{c.joinExpiresAt ? ` · ${st === 'expired' ? 'ended' : 'valid until'} ${fmt(c.joinExpiresAt)}` : ''}.
                {c.joinSentAt ? ` Emailed ${fmt(c.joinSentAt)}.` : ' Not emailed yet.'}</p>
              {c.joinCode && <div className="mt2"><CopyLink url={joinUrl(c.joinCode)} label={c.name} /></div>}
              <div className="row mt3" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <RowAction action={sendLink} collegeId={c.id} label="Email the unique link" busy="Sending…" className="btn p sm" />
                <RowAction action={toggleJoin} collegeId={c.id} label={c.joinEnabled ? 'Switch off' : 'Switch on'} busy="…" />
                <RowAction action={extendJoin} collegeId={c.id} label="Extend 30 days" busy="…" />
                <RowAction action={newJoinLink} collegeId={c.id} label="New link" busy="…" confirmText="Make a new link? The old link stops working at once." />
              </div>
            </>}
          </section>

          <section className="card" aria-labelledby="h-students">
            <h2 className="h3" id="h-students">Students</h2>
            <p className="xs mt1"><b className="tnum">{n.students}</b> student{n.students === 1 ? '' : 's'} · {n.registered} through the link{n.waiting > 0 ? ` · ${n.waiting} waiting to confirm their email` : ''}.
              {c.listSentAt ? ` The list was emailed ${fmt(c.listSentAt)}.` : ' The list has not been emailed yet.'}</p>
            {!off && <div className="mt2"><RowAction action={sendList} collegeId={c.id} label="Email the student list" busy="Sending…" /></div>}
          </section>

          <section className="card" id="faculty" aria-labelledby="h-faculty">
            <h2 className="h3" id="h-faculty">Faculty of this college</h2>
            {faculty.length ? <ul className="xs mt2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>{faculty.map(x => (
              <li key={x.id} className="row between wrap" style={{ padding: '6px 0', borderTop: '1px solid hsl(var(--border))' }}>
                <span><b>{x.name}</b><div className="sub">{x.email}</div><div className="sub">{x.status !== 'active' ? `Account ${x.status}` : x.verified ? 'College verified' : 'College not verified'}{x.last ? `  ·  last sign-in ${fmt(x.last)}` : ''}</div></span>
                {mayProxy && x.status === 'active' ? <form action={startProxy}><input type="hidden" name="userId" value={x.id} /><button type="submit" className="btn o sm" title="Open this college's account on the faculty member's behalf">Sign in as<span className="sr-only"> {x.name}</span></button></form> : null}
              </li>))}</ul>
              : <p className="xs muted mt1">No faculty account for this college yet. Add one through Users and passwords, Import from CSV (role faculty, this college name).</p>}
            {faculty.length > 0 && mayProxy && <p className="xs muted mt2">Signing in as a faculty member lets you do the college's work for them. A banner shows it all the time, and the audit trail records who did what.</p>}
          </section>

          <section className="card" aria-labelledby="h-record">
            <h2 className="h3" id="h-record">This record</h2>
            {off ? <>
              <p className="xs muted mt1">Disabled records are kept for the history. {c.replacedBy ? 'This one was replaced by a record with the corrected email, so it stays disabled.' : 'It can be enabled again if no active college uses the same name or email.'}</p>
              {!c.replacedBy && <div className="mt2"><RowAction action={enableCollege} collegeId={c.id} label="Enable this record" busy="Enabling…" /></div>}
            </> : <>
              <p className="xs muted mt1">The email is wrong? <Link className="ulink" href={`/admin/colleges/${c.id}/edit#replace`}>Replace the email</Link>: a new record is made and this one is disabled.</p>
              <div className="mt2"><RowAction action={disableCollege} collegeId={c.id} label="Disable this record" busy="Disabling…" className="btn dg sm" confirmText={`Disable ${c.name}? Its link stops working and it gets no emails. The record is kept.`} /></div>
            </>}
          </section>
        </aside>
      </div>
    </>
  );
}
