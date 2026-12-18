import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor, stagesOf } from '@/lib/events';
import { evalsFor, publishedAt, resultsOf, teamWithMembers } from '@/lib/compete';
import { Empty } from '@/app/(app)/forum/ui';

export default async function ResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const org = canManageEvents(u);
  const disclosed = found.event.status === 'disclosed' || org;
  const [stages, teams] = await Promise.all([stagesOf(id), teamWithMembers(id)]);
  return (
    <>
      <div className="ph"><div><h1>Results</h1><p>{disclosed ? 'Go / No-Go and final awards for this event.' : 'Results appear here when the organiser discloses them, or when a stage is published.'}</p></div></div>
      {await Promise.all(stages.map(async st => {
        const pub = await publishedAt(st.id);
        const show = org || !!pub || disclosed;
        if (!show) return null;
        const rows = await resultsOf(st.id);
        const evals = await evalsFor(st.id);
        return (
          <section key={st.id} className="card mt3">
            <h2 className="h3">{st.name}</h2>
            <p className="xs muted">{pub ? 'Published' : 'Not published yet (organiser view).'}</p>
            <div className="tbl mt2"><table className="t"><thead><tr><th>Team</th><th>Decision</th><th>Scores / feedback</th>{org && <th>Evaluations</th>}</tr></thead>
              <tbody>{teams.map(t => {
                const d = rows.find(r => r.teamId === t.id);
                const submitted = evals.filter(v => v.teamId === t.id && v.status === 'submitted');
                const scoreLine = submitted.map(v => {
                  const scores = v.scores ? (() => { try { return Object.values(JSON.parse(v.scores) as Record<string, number>); } catch { return []; } })() : [];
                  const avg = scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : null;
                  // Participants see scores and external feedback only (never internal notes).
                  return [avg ? `Avg ${avg}` : null, v.external || null].filter(Boolean).join(' · ');
                }).filter(Boolean).join('; ');
                return <tr key={t.id}><td><b>{t.name}</b></td><td>{d?.decision ?? (t.award && st.sessions !== 'none' ? t.award : '—')}</td>
                  <td className="xs">{scoreLine || '—'}</td>
                  {org && <td className="xs">{submitted.length} submitted</td>}</tr>;
              })}</tbody></table></div>
          </section>
        );
      }))}
      {found.event.status !== 'disclosed' && !org && <Empty title="Not disclosed yet" desc="The organiser releases results at the last lifecycle step." />}
    </>
  );
}
