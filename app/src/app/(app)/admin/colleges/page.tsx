import Link from 'next/link';
import { redirect } from 'next/navigation';
import { sql } from 'drizzle-orm';
import { db } from '@/db';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { collegesAll } from '@/lib/compete';
import { CollegeForm } from '@/components/compete-forms';
import { CcForm, CopyLink, EmailEditor, RowAction, SendAllForm, UploadColleges } from '@/components/college-admin';
import { extendJoin, newJoinLink, sendLink, sendList, toggleJoin } from '../college-actions';
import { joinState, joinUrl } from '@/lib/college-join';
import { getSetting } from '@/lib/settings';
import { isMailConfigured } from '@/lib/mail';
import { fmt } from '@/lib/format';

export const metadata = { title: 'Colleges' };
export const maxDuration = 60;

export default async function CollegesPage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'users.manage') && !can(u, 'system.settings')) redirect('/');
  const [rows, cc, counts] = await Promise.all([
    collegesAll(), getSetting('cc_email'),
    db().execute<{ college: string; students: number; registered: number; waiting: number }>(sql`
      select college, count(*)::int as students, count(*) filter (where self_registered_at is not null)::int as registered,
             count(*) filter (where status = 'unverified')::int as waiting
      from cms.users where role = 'participant' and college is not null group by college`),
  ]);
  const byName = new Map(counts.rows.map(r => [r.college, r]));
  const mail = isMailConfigured();
  const badge = (c: (typeof rows)[number]) => {
    const st = joinState(c);
    return st === 'ok' ? <span className="badge s-ok">Link on</span> : st === 'off' ? <span className="badge s-pend">Link off</span> : <span className="badge s-warn">Link expired</span>;
  };

  return (
    <>
      <div className="ph"><div><h1>Colleges</h1>
        <p>Each college has one secret link for its students to register. Upload the colleges with their contact emails, then copy a link or email it. The college sees its students on its own page.</p></div></div>

      {!mail && <div className="alert warn xs" style={{ marginBottom: 12 }}><span className="ico">!</span><div>Email is not set up, so the Send buttons will not work. You can still copy each link and send it yourself.</div></div>}

      <div className="split">
        <section className="card" aria-labelledby="h-up" style={{ minWidth: 0 }}>
          <h2 className="h3" id="h-up">Upload colleges and contact emails</h2>
          <p className="xs muted mt1">A CSV with the columns <code>college name</code> and <code>email</code>, one contact email per college. A college already in the list gets its email updated. A new one is added with its own link.</p>
          <div className="mt2"><UploadColleges /></div>
        </section>
        <aside className="col g4" style={{ minWidth: 0 }}>
          <section className="card" aria-labelledby="h-cc">
            <h2 className="h3" id="h-cc">Copy address</h2>
            <p className="xs muted mt1">Every email to a college is also copied to this address, so you can see that it went out. {can(u, 'system.settings') ? 'You can change it here or in System settings.' : ''}</p>
            <div className="mt2">{can(u, 'system.settings') ? <CcForm email={cc} /> : <b>{cc}</b>}</div>
          </section>
          <section className="card" aria-labelledby="h-all">
            <h2 className="h3" id="h-all">Send all links</h2>
            <p className="xs muted mt1">Emails each college its registration link, copied to {cc}. Colleges without a contact email, with the link off, or with an expired link are left out.</p>
            <div className="mt2"><SendAllForm /></div>
          </section>
        </aside>
      </div>

      <h2 className="h3 mt4">Colleges and their links ({rows.length})</h2>
      <div className="tbl mt2"><div className="tscroll"><table className="t">
        <thead><tr><th scope="col">College</th><th scope="col">Contact email</th><th scope="col">Registration link</th><th scope="col">Students</th><th scope="col">Actions</th></tr></thead>
        <tbody>{rows.map(c => {
          const n = byName.get(c.name), st = joinState(c);
          return (
            <tr key={c.id}>
              <td style={{ minWidth: 190 }}><b>{c.name}</b>{c.shortName && <div className="sub">{c.shortName}</div>}
                <div className="sub">{[c.city, c.state].filter(Boolean).join(', ') || c.address}</div>
                <div className="sub">Address {c.verifiedAt ? `verified ${fmt(c.verifiedAt)}` : 'not verified'}</div></td>
              <td style={{ minWidth: 250 }}><EmailEditor collegeId={c.id} email={c.contactEmail} name={c.name} /></td>
              <td style={{ minWidth: 300 }}>
                <div className="row" style={{ gap: 6 }}>{badge(c)}<span className="xs muted">{c.joinExpiresAt ? `${st === 'expired' ? 'ended' : 'until'} ${fmt(c.joinExpiresAt)}` : 'no end date'}</span></div>
                <div className="mt1">{c.joinCode ? <CopyLink url={joinUrl(c.joinCode)} label={c.name} /> : <span className="xs muted">No link yet. Use New link.</span>}</div>
                <div className="sub mt1">{c.joinSentAt ? `Link emailed ${fmt(c.joinSentAt)}` : 'Link not emailed yet'}{c.listSentAt && <> · List emailed {fmt(c.listSentAt)}</>}</div>
              </td>
              <td className="xs" style={{ minWidth: 130 }}>
                <b className="tnum">{n?.students ?? 0}</b> student{(n?.students ?? 0) === 1 ? '' : 's'}
                <div className="sub">{n?.registered ?? 0} through the link</div>
                {(n?.waiting ?? 0) > 0 && <div className="sub">{n!.waiting} waiting to confirm email</div>}
              </td>
              <td style={{ minWidth: 220 }}>
                <div className="acts" style={{ flexWrap: 'wrap' }}>
                  <RowAction action={sendLink} collegeId={c.id} label="Email link" busy="Sending…" className="btn p sm" />
                  <RowAction action={sendList} collegeId={c.id} label="Email student list" busy="Sending…" />
                  <RowAction action={toggleJoin} collegeId={c.id} label={c.joinEnabled ? 'Switch off' : 'Switch on'} busy="…" />
                  <RowAction action={extendJoin} collegeId={c.id} label="Extend 30 days" busy="…" />
                  <RowAction action={newJoinLink} collegeId={c.id} label="New link" busy="…" />
                </div>
              </td>
            </tr>);
        })}</tbody>
      </table></div></div>
      <p className="xs muted mt2">A new link stops the old one at once. Students who already registered are not affected. <Link className="ulink" href="/admin/users?tab=students">See all students</Link>.</p>

      <h2 className="h3 mt4">Add or edit a college</h2>
      <div className="mt2"><CollegeForm /></div>
    </>
  );
}
