import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { getEventFor, stagesOf } from '@/lib/events';
import { TEAM_BADGE, membersOfTeam, parseJson, submissionsOf } from '@/lib/compete';
import { fmt } from '@/lib/format';

export default async function TeamPage({ params }: { params: Promise<{ id: string; tid: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id, tid } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const [team] = await db().select().from(s.teams).where(eq(s.teams.id, tid)).limit(1);
  if (!team || team.eventId !== id) notFound();
  const [members, stages, subs] = await Promise.all([membersOfTeam(tid), stagesOf(id), submissionsOf(tid)]);
  return (
    <>
      <nav className="crumb xs page-crumb"><Link href={`/events/${id}/teams`}>Teams</Link> › <b>{team.name}</b></nav>
      <div className="ph"><div><h1>{team.name}</h1><p>{team.topic || 'No topic yet'} · <span className={'badge ' + TEAM_BADGE[team.status]}>{team.status}</span></p></div></div>
      <section className="card"><h2 className="h3">Members</h2>
        <ul className="xs mt2">{members.map(m => <li key={m.id}>{m.name}{m.id === team.leadId ? ' (lead)' : ''} · {m.college || m.email}</li>)}</ul>
      </section>
      <section className="card mt4"><h2 className="h3">Submissions</h2>
        {subs.length ? <div className="tbl mt2"><table className="t"><thead><tr><th>Stage</th><th>Version</th><th>Status</th><th>When</th></tr></thead>
          <tbody>{subs.map(x => <tr key={x.id}><td className="xs">{stages.find(st => st.id === x.stageId)?.name}</td><td>v{x.version}</td><td>{x.status}</td><td className="xs">{fmt(x.at)}
            {parseJson<{ name: string; key?: string }[]>(x.files, []).map(f => f.key
              ? <div key={f.key}><a className="ulink" href={`/api/files?key=${encodeURIComponent(f.key)}`}>{f.name}</a></div>
              : <div key={f.name}>{f.name}</div>)}</td></tr>)}</tbody>
        </table></div> : <p className="xs mt2 muted">None yet.</p>}
      </section>
    </>
  );
}
