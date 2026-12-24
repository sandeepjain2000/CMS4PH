import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canManageEvents, listAllEvents, listMyEvents, STATUS_BADGE, STATUS_LABEL } from '@/lib/events';
import { dateRange, plural, roleLabel } from '@/lib/format';
import { EVENT_STATUS, type EventStatus } from '@/db/schema';
import { Empty } from '../forum/ui';

export const metadata = { title: 'Events' };

const Status = ({ s }: { s: EventStatus }) => <span className={'badge ' + STATUS_BADGE[s]}>{STATUS_LABEL[s]}</span>;

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');

  if (!canManageEvents(u)) {
    const mine = await listMyEvents(u);
    return (
      <>
        <div className="ph"><div><h1>My events</h1><p>Events you take part in. Draft events are not shown until the organiser publishes them.</p></div></div>
        {mine.length ? (
          <div className="tbl"><table className="t">
            <thead><tr><th scope="col">Event</th><th scope="col">Your role</th><th scope="col">Dates</th><th scope="col">Status</th></tr></thead>
            <tbody>{mine.map(e => (
              <tr key={e.id}>
                <td><Link href={`/events/${e.id}`}><b>{e.name}</b></Link><div className="sub">{e.mode === 'team' ? 'Team' : 'Individual'} entry · {plural(e.stages, 'stage')}</div></td>
                <td className="xs">{e.roles.map(roleLabel).join(', ')}</td>
                <td className="xs">{dateRange(e.startsOn, e.endsOn)}</td>
                <td><Status s={e.status} /></td>
              </tr>))}
            </tbody>
          </table></div>
        ) : <div className="tbl"><Empty title="No events yet" desc="When the organiser adds you to an event, it appears here." /></div>}
      </>
    );
  }

  const everything = await listAllEvents(), { status } = await searchParams;
  const archived = everything.filter(e => e.archivedAt), all = everything.filter(e => !e.archivedAt);
  const showArchived = status === 'archived';
  const filter = (EVENT_STATUS as readonly string[]).includes(status ?? '') ? status as EventStatus : null;
  const rows = showArchived ? archived : filter ? all.filter(e => e.status === filter) : all;
  const tab = (k: EventStatus | null, label: string, n: number) => (
    <Link key={k ?? 'all'} href={k ? `/events?status=${k}` : '/events'} className={'tab' + (!showArchived && filter === k ? ' on' : '')} aria-current={!showArchived && filter === k ? 'page' : undefined} style={{ textDecoration: 'none' }}>{label} {n}</Link>
  );
  return (
    <>
      <div className="ph">
        <div><h1>Events</h1><p>Every competition, from draft to results. Create an event, add its stages, then publish it.</p></div>
        <Link className="btn p" href="/events/new">Create event</Link>
      </div>
      <nav className="tabs" aria-label="Filter by status">
        {tab(null, 'All', all.length)}
        {EVENT_STATUS.map(k => tab(k, STATUS_LABEL[k], all.filter(e => e.status === k).length))}
        <Link href="/events?status=archived" className={'tab' + (showArchived ? ' on' : '')} aria-current={showArchived ? 'page' : undefined} style={{ textDecoration: 'none' }}>Archived {archived.length}</Link>
      </nav>
      {rows.length ? (
        <div className="tbl"><table className="t">
          <thead><tr><th scope="col">Event</th><th scope="col">Dates</th><th scope="col">Stages</th><th scope="col">Participants</th><th scope="col">Judges</th><th scope="col">Status</th></tr></thead>
          <tbody>{rows.map(e => (
            <tr key={e.id}>
              <td><Link href={`/events/${e.id}`}><b>{e.name}</b></Link><div className="sub">{e.mode === 'team' ? 'Team' : 'Individual'} entry{e.sponsor ? ` · Sponsor: ${e.sponsor}` : ''}</div></td>
              <td className="xs">{dateRange(e.startsOn, e.endsOn)}</td>
              <td className="xs tnum">{e.stages || <span className="badge s-warn">None yet</span>}</td>
              <td className="xs tnum">{e.participants}</td>
              <td className="xs tnum">{e.judges} of {e.judgesNeeded}</td>
              <td><Status s={e.status} /></td>
            </tr>))}
          </tbody>
        </table></div>
      ) : (
        <div className="tbl"><Empty title={showArchived ? 'No archived events' : filter ? `No events are ${STATUS_LABEL[filter].toLowerCase()}` : 'No events yet'} desc="Create an event to get started.">
          <Link className="btn p sm" href="/events/new">Create event</Link>
        </Empty></div>
      )}
    </>
  );
}
