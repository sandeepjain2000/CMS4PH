import Link from 'next/link';
import { redirect } from 'next/navigation';
import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { STATUS_BADGE, STATUS_LABEL } from '@/lib/events';
import { fmtDate } from '@/lib/format';
import { Empty } from '@/app/(app)/forum/ui';

export const metadata = { title: 'Sponsor home' };

const inr = (n: number) => '₹' + n.toLocaleString('en-IN');

// Sponsor role: the events their account is linked to, with prizes and (once disclosed) the winners
export default async function SponsorHome() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (u.role !== 'sponsor') redirect('/');

  const events = await db().select({
    id: s.events.id, name: s.events.name, status: s.events.status, sponsor: s.events.sponsor, startsOn: s.events.startsOn, endsOn: s.events.endsOn,
    description: s.events.description, prizeEnabled: s.events.prizeEnabled, prizeWinner: s.events.prizeWinner, prizeRunnerUp: s.events.prizeRunnerUp, prizeFinalist: s.events.prizeFinalist,
    teams: sql<number>`(select count(*)::int from cms.teams t where t.event_id = cms.events.id)`,
    colleges: sql<number>`(select count(distinct us.college)::int from cms.team_members tm join cms.teams t on t.id = tm.team_id join cms.users us on us.id = tm.user_id where t.event_id = cms.events.id)`,
  }).from(s.events).innerJoin(s.eventMembers, eq(s.eventMembers.eventId, s.events.id))
    .where(and(eq(s.eventMembers.userId, u.id), eq(s.eventMembers.role, 'sponsor'), ne(s.events.status, 'draft'), isNull(s.events.archivedAt))).orderBy(asc(s.events.startsOn));

  const disclosed = events.filter(e => e.status === 'disclosed').map(e => e.id);
  const winners = disclosed.length ? await db().select({ eventId: s.teams.eventId, team: s.teams.name, award: s.teams.award }).from(s.teams)
    .where(and(inArray(s.teams.eventId, disclosed), isNotNull(s.teams.award))).orderBy(asc(s.teams.award)) : [];

  return (
    <>
      <div className="ph"><div><h1>Sponsor home</h1><p>{u.org ? `${u.org}: ` : ''}the competitions you sponsor, their prizes and, once disclosed, the winners.</p></div></div>
      {!events.length && <Empty title="No sponsored events yet" desc="The organiser links your account to an event on the event form. Ask them if an event you sponsor is missing." />}
      <div className="col g4">
        {events.map(e => {
          const won = winners.filter(w => w.eventId === e.id);
          return (
            <section key={e.id} className="card" aria-labelledby={`h-${e.id}`}>
              <div className="row between wrap">
                <h2 className="h3" id={`h-${e.id}`}><Link className="ulink" href={`/events/${e.id}`}>{e.name}</Link></h2>
                <span className={'badge ' + STATUS_BADGE[e.status]}>{STATUS_LABEL[e.status]}</span>
              </div>
              {e.description && <p className="xs mt1">{e.description}</p>}
              <dl className="facts xs mt2">
                <dt>Dates</dt><dd>{e.startsOn ? `${fmtDate(e.startsOn)} to ${fmtDate(e.endsOn)}` : 'Not set'}</dd>
                <dt>Sponsor on the event</dt><dd>{e.sponsor ?? '—'}</dd>
                <dt>Teams</dt><dd className="tnum">{e.teams} from {e.colleges} college{e.colleges === 1 ? '' : 's'}</dd>
                <dt>Prizes</dt><dd>{e.prizeEnabled ? `Winner ${inr(e.prizeWinner)} · Runner-up ${inr(e.prizeRunnerUp)} · Finalist ${inr(e.prizeFinalist)}` : 'No cash prizes'}</dd>
              </dl>
              {e.status === 'disclosed'
                ? <><h3 className="b mt3">Winners</h3>
                    {won.length ? <ul className="xs mt1" style={{ paddingLeft: 18 }}>{won.map(w => <li key={w.team}><b>{w.award}</b>: {w.team}</li>)}</ul>
                      : <p className="xs muted mt1">Results are disclosed; no awards were recorded.</p>}</>
                : <p className="xs muted mt3">Winners appear here when the organiser discloses the results. You get an email when that happens.</p>}
              <div className="acts mt3">
                <Link className="btn o sm" href={`/events/${e.id}`}>Open the event</Link>
                <Link className="btn o sm" href={`/events/${e.id}/results`}>Results</Link>
                {(e.prizeEnabled || e.status === 'disclosed') && <Link className="btn o sm" href={`/events/${e.id}/prizes`}>Prizes</Link>}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
