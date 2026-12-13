import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor, stagesOf } from '@/lib/events';
import { canSubmitNow, latestSubmission, myTeam, parseJson, teamWithMembers } from '@/lib/compete';
import { SubmitForm } from '@/components/compete-forms';
import { isS3Configured } from '@/lib/s3';
import { fmt } from '@/lib/format';
import { Empty } from '@/app/(app)/forum/ui';

export default async function SubmissionsPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const org = canManageEvents(u);
  const stages = (await stagesOf(id)).filter(st => st.teamSubmits);
  const mine = await myTeam(id, u.id);
  const teams = org || found.roles.includes('faculty') || found.roles.includes('judge') ? await teamWithMembers(id) : mine ? await teamWithMembers(id).then(xs => xs.filter(t => t.id === mine.id)) : [];

  return (
    <>
      <div className="ph"><div><h1>Submissions</h1><p>Up to three versions per stage. The latest is judged. A 1 day grace period follows each deadline.</p></div></div>
      {mine && stages.map(async st => {
        const latest = await latestSubmission(mine.id, st.id);
        const open = canSubmitNow(found.event, st, mine);
        return (
          <section key={st.id} className="card mt3">
            <h2 className="h3">{st.name}</h2>
            <p className="xs mt1">{st.instructions || 'Submit files, links or text as the stage requires.'}</p>
            {latest && <p className="xs mt1">Latest: v{latest.version} · {latest.status} · {fmt(latest.at)}{latest.summary ? ` · ${latest.summary}` : ''}
              {parseJson<{ name: string; key?: string }[]>(latest.files, []).map(f => f.key
                ? <span key={f.key}> · <a className="ulink" href={`/api/files?key=${encodeURIComponent(f.key)}`}>{f.name}</a></span>
                : <span key={f.name}> · {f.name}</span>)}
            </p>}
            {open ? <div className="mt3"><SubmitForm eventId={id} stageId={st.id} s3ok={isS3Configured()} draft={latest?.status === 'draft' ? latest : undefined} /></div> : <p className="xs muted mt2">Not open for you right now.</p>}
          </section>
        );
      })}
      {(org || found.roles.includes('faculty') || found.roles.includes('judge')) && (
        <section className="mt4">
          <h2 className="h3">All teams</h2>
          {teams.length ? <div className="tbl mt2"><table className="t"><thead><tr><th>Team</th>{stages.map(st => <th key={st.id}>{st.name}</th>)}</tr></thead>
            <tbody>{await Promise.all(teams.map(async t => (
              <tr key={t.id}><td><b>{t.name}</b></td>
                {await Promise.all(stages.map(async st => { const l = await latestSubmission(t.id, st.id); return <td key={st.id} className="xs">{l ? `v${l.version} · ${l.status}` : '—'}</td>; }))}
              </tr>
            )))}</tbody></table></div> : <Empty title="No teams" />}
        </section>
      )}
    </>
  );
}
