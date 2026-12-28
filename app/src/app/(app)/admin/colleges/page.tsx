import Link from 'next/link';
import { redirect } from 'next/navigation';
import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { CcForm, CopyLink, RowAction, SendAllForm, UploadColleges } from '@/components/college-admin';
import { IconEye, IconLogin, IconMail, IconPencil, IconPlus, IconUpload } from '@/components/icons';
import { startProxy } from '@/app/proxy-actions';
import { sendLink } from '../college-actions';
import { joinState, joinUrl } from '@/lib/college-join';
import { getSetting } from '@/lib/settings';
import { isMailConfigured } from '@/lib/mail';
import { fmt } from '@/lib/format';

export const metadata = { title: 'Colleges' };
export const maxDuration = 60;

const TABS = [['active', 'Active'], ['disabled', 'Disabled'], ['all', 'All']] as const;

export default async function CollegesPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; upload?: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'users.manage') && !can(u, 'system.settings')) redirect('/');
  const sp = await searchParams;
  const status = TABS.some(t => t[0] === sp.status) ? sp.status! : 'active', q = (sp.q ?? '').trim().slice(0, 80).toLowerCase();
  const mayProxy = can(u, 'users.proxy');
  const [everything, cc, counts, faculty] = await Promise.all([
    db().select().from(s.colleges).orderBy(asc(s.colleges.name)), getSetting('cc_email'),
    db().execute<{ college: string; students: number; registered: number; waiting: number }>(sql`
      select college, count(*)::int as students, count(*) filter (where self_registered_at is not null)::int as registered,
             count(*) filter (where status = 'unverified')::int as waiting
      from cms.users where role = 'participant' and college is not null group by college`),
    mayProxy ? db().select({ id: s.users.id, name: s.users.name, college: s.users.college }).from(s.users).where(and(eq(s.users.role, 'faculty'), eq(s.users.status, 'active'), isNotNull(s.users.college))).orderBy(s.users.name) : Promise.resolve([]),
  ]);
  const facultyBy = new Map<string, { id: string; name: string }[]>();
  for (const f of faculty) facultyBy.set(f.college!, [...(facultyBy.get(f.college!) ?? []), { id: f.id, name: f.name }]);
  const byName = new Map(counts.rows.map(r => [r.college, r]));
  const nActive = everything.filter(c => !c.disabledAt).length, nOff = everything.length - nActive;
  const rows = everything.filter(c => (status === 'all' || (status === 'active') === !c.disabledAt)
    && (!q || [c.name, c.shortName, c.contactName, c.contactEmail, c.city, c.state].some(x => (x ?? '').toLowerCase().includes(q))));
  const mail = isMailConfigured();
  const badge = (c: (typeof rows)[number]) => {
    if (c.disabledAt) return <span className="badge s-fail">Disabled</span>;
    const st = joinState(c);
    return st === 'ok' ? <span className="badge s-ok">Link on</span> : st === 'off' ? <span className="badge s-pend">Link off</span> : <span className="badge s-warn">Link expired</span>;
  };
  const href = (o: Record<string, string>) => '/admin/colleges?' + new URLSearchParams({ ...(q ? { q } : {}), ...(status !== 'active' ? { status } : {}), ...o }).toString();

  return (
    <>
      <div className="ph"><div><h1>Colleges</h1>
        <p>One record per college. The contact email identifies the record and cannot be changed; the college name and the contact person can. Each college has its own registration link for students.</p></div>
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn o" href="/admin/colleges?upload=1#upload"><IconUpload /> <span style={{ marginLeft: 6 }}>Upload CSV</span></Link>
          <Link className="btn p" href="/admin/colleges/new"><IconPlus /> <span style={{ marginLeft: 6 }}>Add college</span></Link>
        </div>
      </div>

      {!mail && <div className="alert warn xs" style={{ marginBottom: 12 }}><span className="ico">!</span><div>Email is not set up, so the email buttons will not work. You can still copy each link and send it yourself.</div></div>}

      {sp.upload === '1' && (
        <section className="card" id="upload" aria-labelledby="h-up" style={{ marginBottom: 16 }}>
          <div className="row between"><h2 className="h3" id="h-up">Upload colleges from a CSV file</h2><Link className="ulink xs" href={href({})}>Close</Link></div>
          <p className="xs muted mt1">Columns: <code>college name</code>, <code>email</code> and, if you like, <code>contact person</code>. A row whose email or college name is already in the list is ignored without an error, so tomorrow's longer list can repeat today's. Only new colleges are added, each with its own link. To fix a record that is already there, use Edit on its row.</p>
          <div className="mt2"><UploadColleges /></div>
        </section>
      )}

      <nav className="tabs" aria-label="Filter by status">
        {TABS.map(([k, l]) => <Link key={k} href={href({ status: k })} className={'tab' + (status === k ? ' on' : '')} aria-current={status === k ? 'page' : undefined} style={{ textDecoration: 'none' }}>{l} {k === 'active' ? nActive : k === 'disabled' ? nOff : everything.length}</Link>)}
      </nav>
      <form method="get" action="/admin/colleges" className="toolbar" role="search">
        {status !== 'active' && <input type="hidden" name="status" value={status} />}
        <label className="sr-only" htmlFor="q">Search colleges</label>
        <input className="in" id="q" name="q" defaultValue={sp.q ?? ''} placeholder="Search name, contact, email, city" style={{ width: 320, maxWidth: '100%' }} autoComplete="off" />
        <button type="submit" className="btn o">Search</button>
        {q && <Link className="ulink xs" href={href({}).replace(/([?&])q=[^&]*&?/, '$1').replace(/[?&]$/, '')}>Clear</Link>}
        <span className="xs muted" style={{ marginLeft: 'auto' }}>{rows.length} of {status === 'all' ? everything.length : status === 'active' ? nActive : nOff}</span>
      </form>

      <div className="tbl"><div className="tscroll"><table className="t">
        <thead><tr><th scope="col">College</th><th scope="col">Contact</th><th scope="col">Registration link</th><th scope="col">Students</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{rows.length ? rows.map(c => {
          const n = byName.get(c.name), off = !!c.disabledAt, st = joinState(c);
          return (
            <tr key={c.id} className={off ? 'is-off' : undefined}>
              <td style={{ minWidth: 200 }}><Link href={`/admin/colleges/${c.id}`}><b>{c.name}</b></Link>{c.shortName && <span className="xs muted"> · {c.shortName}</span>}
                <div className="sub">{[c.city, c.state].filter(Boolean).join(', ') || 'No place yet'}</div></td>
              <td style={{ minWidth: 200 }}>{c.contactName ? <b>{c.contactName}</b> : <span className="muted">No contact person</span>}
                <div className="sub">{c.contactEmail ?? <span className="badge s-warn">No email yet</span>}</div></td>
              <td style={{ minWidth: 190 }}>
                <div className="row" style={{ gap: 6 }}>{badge(c)}{!off && <span className="xs muted">{c.joinExpiresAt ? `${st === 'expired' ? 'ended' : 'until'} ${fmt(c.joinExpiresAt)}` : 'no end date'}</span>}</div>
                {!off && c.joinCode && <div className="mt1"><CopyLink compact url={joinUrl(c.joinCode)} label={c.name} /></div>}
                <div className="sub mt1">{off ? (c.disabledReason ?? 'Disabled') : c.joinSentAt ? `Link emailed ${fmt(c.joinSentAt)}` : 'Link not emailed yet'}</div>
              </td>
              <td className="xs" style={{ minWidth: 120 }}>
                <b className="tnum">{n?.students ?? 0}</b> student{(n?.students ?? 0) === 1 ? '' : 's'}
                <div className="sub">{n?.registered ?? 0} through the link</div>
                {(n?.waiting ?? 0) > 0 && <div className="sub">{n!.waiting} waiting to confirm email</div>}
              </td>
              <td style={{ width: 1, whiteSpace: 'nowrap' }}>
                <div className="row-icons">
                  <Link className="icon-btn" href={`/admin/colleges/${c.id}`} aria-label={`View ${c.name}`} title="View"><IconEye /></Link>
                  {!off && <Link className="icon-btn" href={`/admin/colleges/${c.id}/edit`} aria-label={`Edit ${c.name}`} title="Edit"><IconPencil /></Link>}
                  {!off && <RowAction action={sendLink} collegeId={c.id} label={`Email the unique link to ${c.name}`} busy="…" icon={<IconMail />} />}
                  {!off && mayProxy && (() => {
                    const fac = facultyBy.get(c.name) ?? [];
                    if (fac.length === 1) return (
                      <form action={startProxy}><input type="hidden" name="userId" value={fac[0].id} />
                        <button type="submit" className="icon-btn" aria-label={`Sign in as ${fac[0].name}, faculty of ${c.name}`} title={`Sign in as ${fac[0].name} (faculty)`}><IconLogin /></button></form>);
                    if (fac.length > 1) return <Link className="icon-btn" href={`/admin/colleges/${c.id}#faculty`} aria-label={`Choose which of the ${fac.length} faculty accounts of ${c.name} to sign in as`} title={`${fac.length} faculty accounts: choose one`}><IconLogin /></Link>;
                    return null;
                  })()}
                </div>
              </td>
            </tr>);
        }) : <tr><td colSpan={5} className="xs muted" style={{ padding: 18 }}>{q ? 'No college matches your search.' : status === 'disabled' ? 'No disabled records.' : 'No colleges yet. Add one, or upload a CSV file.'}</td></tr>}
        </tbody>
      </table></div></div>
      <p className="xs muted mt2">View shows everything about a record, including the link controls, the student list email and its history. A disabled record is kept but cannot be used.</p>

      <div className="split mt4">
        <section className="card" aria-labelledby="h-cc" style={{ minWidth: 0 }}>
          <h2 className="h3" id="h-cc">Copy address</h2>
          <p className="xs muted mt1">Every email to a college is also copied to this address, so you can see that it went out. {can(u, 'system.settings') ? 'It can also be changed in System settings.' : ''}</p>
          <div className="mt2">{can(u, 'system.settings') ? <CcForm email={cc} /> : <b>{cc}</b>}</div>
        </section>
        <section className="card" aria-labelledby="h-all" style={{ minWidth: 0 }}>
          <h2 className="h3" id="h-all">Send all links</h2>
          <p className="xs muted mt1">Emails each active college its registration link, copied to {cc}. Colleges without a contact email, with the link off, or with an expired link are left out. {can(u, 'system.settings') && <><Link className="ulink" href="/admin/settings">Edit the email text</Link> (a draft is ready).</>}</p>
          <div className="mt2"><SendAllForm /></div>
        </section>
      </div>
    </>
  );
}
