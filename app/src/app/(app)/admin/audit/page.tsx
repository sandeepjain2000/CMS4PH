import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { auditFacets, queryAudit, type AuditFilter } from '@/lib/audit';
import { fmtSec, roleLabel } from '@/lib/format';
import { pick, qs } from '@/lib/query-string';
import { Pager, SortTh } from '@/components/table-controls';
import { Empty } from '../../forum/ui';

export const metadata = { title: 'Audit trail' };
const KEYS = ['from', 'to', 'actor', 'action', 'event', 'q', 'sort', 'dir'];
const BASE = '/admin/audit';

// Dates on this screen are IST calendar days
const istDay = (daysAgo: number) => new Date(Date.now() + 330 * 60_000 - daysAgo * 86_400_000).toISOString().slice(0, 10);

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'audit.view')) redirect('/');
  const sp = await searchParams, params = pick(sp, KEYS);
  const f: AuditFilter = { ...params, page: Number(Array.isArray(sp.page) ? sp.page[0] : sp.page) || 1 };
  const [res, facets] = await Promise.all([queryAudit(f), auditFacets()]);
  const sort = params.sort || 'when', dir = params.dir === 'asc' ? 'asc' : 'desc';
  const filtered = ['from', 'to', 'actor', 'action', 'event', 'q'].some(k => params[k]);
  const linkEvents = can(u, 'events.manage');
  const exportParams = { ...params };

  const field = (id: string, label: string, el: React.ReactNode, w = 150) => (
    <div className="fld" style={{ minWidth: w, margin: 0 }}><label className="lbl" htmlFor={id}>{label}</label>{el}</div>
  );
  return (
    <>
      <div className="ph"><div><h1>Audit trail</h1>
        <p>Who did what, and when. Sign-ins, changes to events, teams, judging, slots, certificates, accounts and settings, and every email sent. Entries cannot be edited or deleted here.</p></div></div>

      <form method="get" action={BASE} className="card" aria-label="Filter the audit trail">
        <input type="hidden" name="sort" value={sort} /><input type="hidden" name="dir" value={dir} />
        <div className="row wrap" style={{ gap: 12, alignItems: 'flex-end' }}>
          {field('a-from', 'From (IST)', <input className="in sm" id="a-from" type="date" name="from" defaultValue={params.from} />, 140)}
          {field('a-to', 'To (IST)', <input className="in sm" id="a-to" type="date" name="to" defaultValue={params.to} />, 140)}
          {field('a-actor', 'Who', <select className="in sm" id="a-actor" name="actor" defaultValue={params.actor ?? ''}>
            <option value="">Anyone</option>{facets.hasSystem && <option value="system">System (automatic)</option>}
            {facets.actors.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>)}
          {field('a-action', 'Action', <select className="in sm" id="a-action" name="action" defaultValue={params.action ?? ''}>
            <option value="">Any action</option>{facets.actions.map(a => <option key={a} value={a}>{a}</option>)}</select>, 190)}
          {field('a-event', 'Event', <select className="in sm" id="a-event" name="event" defaultValue={params.event ?? ''}>
            <option value="">Any event</option>{facets.events.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select>, 190)}
          {field('a-q', 'Search', <input className="in sm" id="a-q" type="search" name="q" maxLength={100} placeholder="Name, object, details" defaultValue={params.q} />, 200)}
        </div>
        <div className="row wrap mt3" style={{ gap: 8, alignItems: 'center' }}>
          <button type="submit" className="btn p sm">Apply filters</button>
          <Link className="btn o sm" href={BASE}>Clear</Link>
          <span className="xs muted" style={{ marginLeft: 8 }}>Quick range:</span>
          <Link className="ulink xs" href={`${BASE}${qs(params, { from: istDay(0), to: istDay(0), page: 1 })}`}>Today</Link>
          <Link className="ulink xs" href={`${BASE}${qs(params, { from: istDay(6), to: istDay(0), page: 1 })}`}>Last 7 days</Link>
          <Link className="ulink xs" href={`${BASE}${qs(params, { from: istDay(29), to: istDay(0), page: 1 })}`}>Last 30 days</Link>
          <span style={{ flex: 1 }} />
          <a className="btn o sm" href={`/api/audit/export${qs(exportParams)}`}>Download CSV ({res.total.toLocaleString('en-IN')})</a>
        </div>
      </form>

      {res.rows.length ? (
        <>
          <div className="tbl mt3"><div className="tscroll"><table className="t">
            <thead><tr>
              <SortTh label="When (IST)" k="when" sort={sort} dir={dir} base={BASE} params={params} />
              <SortTh label="Who" k="who" sort={sort} dir={dir} base={BASE} params={params} />
              <SortTh label="Action" k="action" sort={sort} dir={dir} base={BASE} params={params} />
              <SortTh label="Object" k="object" sort={sort} dir={dir} base={BASE} params={params} />
              <SortTh label="Event" k="event" sort={sort} dir={dir} base={BASE} params={params} />
              <th scope="col">Details</th>
            </tr></thead>
            <tbody>{res.rows.map(r => (
              <tr key={r.id}>
                <td className="xs" style={{ whiteSpace: 'nowrap' }}>{fmtSec(r.at)}</td>
                <td className="xs">{r.who ?? <span className="muted">System (automatic)</span>}{r.whoRole && <div className="sub">{roleLabel(r.whoRole)}</div>}</td>
                <td className="xs"><b>{r.action}</b></td>
                <td className="xs">{r.object}</td>
                <td className="xs">{r.eventName ? (linkEvents && r.eventId ? <Link className="ulink" href={`/events/${r.eventId}`}>{r.eventName}</Link> : r.eventName) : <span className="muted">—</span>}</td>
                <td className="xs" style={{ maxWidth: 360, overflowWrap: 'anywhere' }}>{r.note || <span className="muted">—</span>}</td>
              </tr>
            ))}</tbody></table></div></div>
          <Pager base={BASE} params={params} page={res.page} pages={res.pages} total={res.total} size={res.size} noun="entries" />
        </>
      ) : (
        <div className="mt3">{filtered
          ? <Empty title="No entries match these filters" desc="Widen the dates or clear a filter." />
          : <Empty title="Nothing recorded yet" desc="Entries appear here as people use the system." />}
          {filtered && <p className="mt2"><Link className="btn o sm" href={BASE}>Clear the filters</Link></p>}</div>
      )}
    </>
  );
}
