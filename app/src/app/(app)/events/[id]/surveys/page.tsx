import { notFound, redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor } from '@/lib/events';
import { surveysOf } from '@/lib/compete';
import { SurveyCreate, SurveyRespond } from '@/components/compete-forms';
import { Empty } from '@/app/(app)/forum/ui';

export default async function SurveysPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const org = canManageEvents(u);
  const list = await surveysOf(id);
  const mine = list.length ? await db().select().from(s.surveyResponses).where(eq(s.surveyResponses.userId, u.id)) : [];
  return (
    <>
      <div className="ph"><div><h1>Survey</h1><p>A short rating after the event.</p></div></div>
      {org && <SurveyCreate eventId={id} />}
      {list.length ? list.map(sv => {
        const done = mine.find(r => r.surveyId === sv.id);
        return (
          <section key={sv.id} className="card mt3">
            <h2 className="h3">{sv.title}</h2>
            {sv.body && <p className="xs mt1">{sv.body}</p>}
            {done ? <p className="xs mt2">You rated this {done.rating}/5.</p> : <SurveyRespond eventId={id} surveyId={sv.id} />}
          </section>
        );
      }) : !org && <Empty title="No survey yet" />}
    </>
  );
}
