import { notFound, redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor, membersOf, stagesOf } from '@/lib/events';
import { evalsFor, rubricOf, teamWithMembers } from '@/lib/compete';
import { assignJudge, publishStage, startFinals } from '@/app/(app)/events/compete-actions';
import { EvalForm } from '@/components/compete-forms';
import { Empty } from '@/app/(app)/forum/ui';

export default async function JudgingPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const org = canManageEvents(u);
  if (!org && !found.roles.includes('judge')) redirect(`/events/${id}`);
  const [stages, teams, criteria, judges] = await Promise.all([stagesOf(id), teamWithMembers(id), rubricOf(id), membersOf(id, ['judge'])]);
  const assigns = await db().select().from(s.judgeAssignments);
  const finals = await db().select().from(s.finalsStarted);
  const started = new Set(finals.map(x => x.stageId));
  return (
    <>
      <div className="ph"><div><h1>Judging</h1><p>Organiser reviews earlier stages. Judges score the teams assigned to them after finals start.</p></div></div>
      {!criteria.length && org && <div className="alert warn xs"><span className="ico">!</span><div>No rubric yet. Seed data adds one for the demo events.</div></div>}
      {stages.map(async st => {
        const evals = await evalsFor(st.id);
        const active = teams.filter(t => t.status === 'active' || t.status === 'overdue');
        return (
          <section key={st.id} className="card mt3">
            <div className="row between wrap"><h2 className="h3">{st.seq}. {st.name}</h2>
              {org && <form action={publishStage}><input type="hidden" name="eventId" value={id} /><input type="hidden" name="stageId" value={st.id} /><button className="btn o sm">Publish this stage</button></form>}
            </div>
            {org && !st.teamSubmits && !started.has(st.id) && (
              <form action={startFinals} className="mt2"><input type="hidden" name="eventId" value={id} /><input type="hidden" name="stageId" value={st.id} /><button className="btn p sm">Start finals</button></form>
            )}
            {active.length ? active.map(t => {
              const mine = evals.find(v => v.teamId === t.id && v.judgeId === u.id);
              const a = assigns.find(x => x.stageId === st.id && x.teamId === t.id);
              const canScore = org || (u.role === 'judge' && a?.judgeId === u.id && (st.teamSubmits || started.has(st.id)));
              return (
                <div key={t.id} className="mt3" style={{ borderTop: '1px solid hsl(var(--border))', paddingTop: 12 }}>
                  <div className="row between wrap"><b>{t.name}</b><span className="xs muted">{evals.filter(v => v.teamId === t.id && v.status === 'submitted').length} submitted</span></div>
                  {org && (
                    <form action={assignJudge} className="row wrap mt1" style={{ gap: 6 }}>
                      <input type="hidden" name="eventId" value={id} /><input type="hidden" name="stageId" value={st.id} /><input type="hidden" name="teamId" value={t.id} />
                      <select className="in sm" name="judgeId" defaultValue={a?.judgeId ?? ''}><option value="">No judge</option>{judges.map(j => <option key={j.id} value={j.id}>{j.name}</option>)}</select>
                      <button className="btn o sm">Assign</button>
                    </form>
                  )}
                  {canScore && <div className="mt2"><EvalForm eventId={id} stageId={st.id} teamId={t.id} criteria={criteria} existing={mine} /></div>}
                </div>
              );
            }) : <Empty title="No active teams" />}
          </section>
        );
      })}
    </>
  );
}
