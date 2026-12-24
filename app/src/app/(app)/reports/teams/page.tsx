import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { queryMembers, queryTeams, reportCounts, reportFacets, EVENT_STATUSES, TEAM_STATUSES, TOPIC_STATUSES, type ReportFilter } from '@/lib/team-report';
import { STATUS_BADGE, STATUS_LABEL } from '@/lib/events';
import { TEAM_BADGE, TOPIC_LABEL } from '@/lib/compete';
import { pick, qs } from '@/lib/query-string';
import { Pager, SortTh } from '@/components/table-controls';
import { Empty } from '../../forum/ui';

export const metadata = { title: 'Teams and members' };
const KEYS = ['view', 'q', 'event', 'eventStatus', 'teamStatus', 'topicStatus', 'college', 'role', 'cert', 'sort', 'dir'];
const BASE = '/reports/teams';
const TOPIC_BADGE: Record<string, string> = { pending: 's-pend', approved: 's-ok', change: 's-warn' };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default async function TeamsReportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'reports.view')) redirect('/');
  const sp = await searchParams, params = pick(sp, KEYS);
  const view = params.view === 'members' ? 'members' : 'teams';
  const f: ReportFilter = { ...params, page: Number(Array.isArray(sp.page) ? sp.page[0] : sp.page) || 1 };
  const sort = params.sort || (view === 'members' ? 'name' : 'event'), dir = params.dir === 'desc' ? 'desc' : 'asc';
  const [counts, facets] = await Promise.all([reportCounts(f), reportFacets()]);
  const teamsRes = view === 'teams' ? await queryTeams(f) : null, membersRes = view === 'members' ? await queryMembers(f) : null;
  const res = teamsRes ?? membersRes!;
  const link = can(u, 'events.manage');   // the organiser can open the event and team pages; the links are left out where they would not open
  const filtered = ['q', 'event', 'eventStatus', 'teamStatus', 'topicStatus', 'college', 'role', 'cert'].some(k => params[k]);
  const th = { sort, dir, base: BASE, params };
  const viewParams = { ...params, sort: undefined, dir: undefined };
  const exportQs = qs({ ...params, sort, dir });

  const field = (id: string, label: string, el: React.ReactNode, w = 150) => (
    <div className="fld" style={{ minWidth: w, margin: 0 }}><label className="lbl" htmlFor={id}>{label}</label>{el}</div>
  );
  const select = (id: string, name: string, label: string, opts: [string, string][], any: string, w?: number) =>
    field(id, label, <select className="in sm" id={id} name={name} defaultValue={params[name] ?? ''}><option value="">{any}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>, w);

  return (
    <>
      <div className="ph"><div><h1>Teams and members</h1>
        <p>Every team and every team member across all events, with their statuses. Filter, sort and download. Nothing here can be changed.</p></div></div>

      <section className="cards" aria-label="Totals for the current filters">
        <div className="card"><div className="b tnum">{counts.teams.toLocaleString('en-IN')}</div><p className="xs muted">Teams</p></div>
        <div className="card"><div className="b tnum">{counts.members.toLocaleString('en-IN')}</div><p className="xs muted">Team members</p></div>
        <div className="card"><div className="b tnum">{facets.events.length}</div><p className="xs muted">Events in the system</p></div>
      </section>

      <nav className="tabs mt3" aria-label="View">
        <Link className={'tab' + (view === 'teams' ? ' on' : '')} aria-current={view === 'teams' ? 'page' : undefined} href={`${BASE}${qs(viewParams, { view: 'teams', page: 1 })}`} style={{ textDecoration: 'none' }}>One row per team</Link>
        <Link className={'tab' + (view === 'members' ? ' on' : '')} aria-current={view === 'members' ? 'page' : undefined} href={`${BASE}${qs(viewParams, { view: 'members', page: 1 })}`} style={{ textDecoration: 'none' }}>One row per member</Link>
      </nav>

      <form method="get" action={BASE} className="card" aria-label="Filter the report">
        <input type="hidden" name="view" value={view} /><input type="hidden" name="sort" value={sort} /><input type="hidden" name="dir" value={dir} />
        <div className="row wrap" style={{ gap: 12, alignItems: 'flex-end' }}>
          {field('r-q', 'Search', <input className="in sm" id="r-q" type="search" name="q" maxLength={100} placeholder="Team, member, email, ID, college, topic" defaultValue={params.q} />, 260)}
          {select('r-event', 'event', 'Event', facets.events.map(e => [e.id, e.name]), 'All events', 200)}
          {select('r-es', 'eventStatus', 'Event status', EVENT_STATUSES.map(v => [v, STATUS_LABEL[v]]), 'Any status', 170)}
          {select('r-ts', 'teamStatus', 'Team status', TEAM_STATUSES.map(v => [v, cap(v)]), 'Any status')}
          {select('r-tp', 'topicStatus', 'Topic status', TOPIC_STATUSES.map(v => [v, TOPIC_LABEL[v]]), 'Any status')}
          {select('r-col', 'college', 'College', facets.colleges.map(c => [c, c]), 'All colleges', 200)}
          {view === 'members' && select('r-role', 'role', 'Role in team', [['lead', 'Team lead'], ['member', 'Member']], 'Anyone')}
          {view === 'members' && select('r-cert', 'cert', 'Certificate', [['yes', 'Has one'], ['no', 'Not yet']], 'Any')}
        </div>
        <div className="row wrap mt3" style={{ gap: 8, alignItems: 'center' }}>
          <button type="submit" className="btn p sm">Apply filters</button>
          <Link className="btn o sm" href={`${BASE}${qs({ view })}`}>Clear</Link>
          <span style={{ flex: 1 }} />
          <a className="btn o sm" href={`/api/reports/teams${exportQs}`}>Download CSV ({res.total.toLocaleString('en-IN')} rows)</a>
        </div>
      </form>

      {res.total === 0 ? (
        <div className="mt3"><Empty title={filtered ? 'Nothing matches these filters' : 'No teams yet'} desc={filtered ? 'Clear a filter or search for something else.' : 'Teams appear here once they are created in an event.'} />
          {filtered && <p className="mt2"><Link className="btn o sm" href={`${BASE}${qs({ view })}`}>Clear the filters</Link></p>}</div>
      ) : (
        <>
          <div className="tbl mt3"><div className="tscroll">
            {teamsRes && (
              <table className="t">
                <thead><tr>
                  <SortTh label="Event" k="event" {...th} /><SortTh label="Event status" k="eventStatus" {...th} />
                  <SortTh label="Team" k="team" {...th} /><SortTh label="Team status" k="teamStatus" {...th} />
                  <th scope="col">Topic</th><SortTh label="Topic status" k="topicStatus" {...th} />
                  <SortTh label="Lead" k="lead" {...th} /><SortTh label="Members" k="members" {...th} />
                  <SortTh label="Submitted" k="submissions" {...th} /><th scope="col">Award</th>
                </tr></thead>
                <tbody>{teamsRes.rows.map(r => (
                  <tr key={r.teamId}>
                    <td className="xs">{link ? <Link className="ulink" href={`/events/${r.eventId}`}>{r.event}</Link> : r.event}</td>
                    <td className="xs"><span className={'badge ' + STATUS_BADGE[r.eventStatus]}>{STATUS_LABEL[r.eventStatus]}</span></td>
                    <td className="xs"><b>{link ? <Link className="ulink" href={`/events/${r.eventId}/teams/${r.teamId}`}>{r.team}</Link> : r.team}</b></td>
                    <td className="xs"><span className={'badge ' + TEAM_BADGE[r.teamStatus]}>{cap(r.teamStatus)}</span></td>
                    <td className="xs" style={{ maxWidth: 220 }}>{r.topic || <span className="muted">No topic</span>}</td>
                    <td className="xs"><span className={'badge ' + TOPIC_BADGE[r.topicStatus]}>{TOPIC_LABEL[r.topicStatus]}</span></td>
                    <td className="xs">{r.lead ?? '—'}</td>
                    <td className="xs tnum"><b>{r.members}</b><div className="sub" style={{ maxWidth: 220 }}>{r.memberNames}</div></td>
                    <td className="xs tnum">{r.submitted} of {r.stages}</td>
                    <td className="xs">{r.award || <span className="muted">—</span>}</td>
                  </tr>))}
                </tbody></table>)}
            {membersRes && (
              <table className="t">
                <thead><tr>
                  <SortTh label="Member" k="name" {...th} /><SortTh label="ID" k="code" {...th} /><SortTh label="College" k="college" {...th} />
                  <SortTh label="Role" k="role" {...th} /><SortTh label="Team" k="team" {...th} /><SortTh label="Team status" k="teamStatus" {...th} />
                  <SortTh label="Topic status" k="topicStatus" {...th} /><SortTh label="Event" k="event" {...th} /><SortTh label="Event status" k="eventStatus" {...th} />
                  <SortTh label="Certificate" k="certificate" {...th} /><SortTh label="Account" k="account" {...th} />
                </tr></thead>
                <tbody>{membersRes.rows.map(r => (
                  <tr key={`${r.teamId}-${r.userId}`}>
                    <td className="xs"><b>{r.name}</b><div className="sub">{r.email}</div></td>
                    <td className="xs"><code>{r.code ?? '—'}</code></td>
                    <td className="xs">{r.college ?? <span className="muted">—</span>}</td>
                    <td className="xs">{r.isLead ? <span className="badge s-ok">Lead</span> : 'Member'}</td>
                    <td className="xs">{link ? <Link className="ulink" href={`/events/${r.eventId}/teams/${r.teamId}`}>{r.team}</Link> : r.team}</td>
                    <td className="xs"><span className={'badge ' + TEAM_BADGE[r.teamStatus]}>{cap(r.teamStatus)}</span></td>
                    <td className="xs"><span className={'badge ' + TOPIC_BADGE[r.topicStatus]}>{TOPIC_LABEL[r.topicStatus]}</span></td>
                    <td className="xs">{link ? <Link className="ulink" href={`/events/${r.eventId}`}>{r.event}</Link> : r.event}</td>
                    <td className="xs"><span className={'badge ' + STATUS_BADGE[r.eventStatus]}>{STATUS_LABEL[r.eventStatus]}</span></td>
                    <td className="xs">{r.certificate ? <span className="badge s-ok">Uploaded</span> : <span className="muted">Not yet</span>}</td>
                    <td className="xs">{r.account === 'disabled' ? <span className="badge s-fail">Disabled</span> : cap(r.account)}</td>
                  </tr>))}
                </tbody></table>)}
          </div></div>
          <Pager base={BASE} params={{ ...params, sort, dir }} page={res.page} pages={res.pages} total={res.total} size={res.size} noun={view === 'teams' ? 'teams' : 'members'} />
        </>
      )}
    </>
  );
}
