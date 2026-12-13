import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor, isEditable, stagesOf, stageState, toInputIST } from '@/lib/events';
import { StageForm } from '@/components/event-forms';

export const metadata = { title: 'Stage' };

// /events/[id]/stages/new adds a stage; /events/[id]/stages/[stageId] edits one
export default async function StagePage({ params }: { params: Promise<{ id: string; sid: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id, sid } = await params;
  if (!canManageEvents(u)) redirect(`/events/${id}`);
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const { event: e } = found;
  if (!isEditable(e)) redirect(`/events/${id}`);
  const all = await stagesOf(id);
  const isNew = sid === 'new', st = isNew ? null : all.find(x => x.id === sid);
  if (!isNew && !st) notFound();

  // A new stage opens when the previous one is due, for a week, by default
  const last = all.at(-1), week = 7 * 24 * 3600 * 1000;
  const opens = st ? st.opensAt : last ? last.deadlineAt : new Date(Date.now() + 24 * 3600 * 1000);
  const initial = st
    ? { id: st.id, name: st.name, teamSubmits: st.teamSubmits, acceptsFiles: st.acceptsFiles, acceptsLinks: st.acceptsLinks, acceptsText: st.acceptsText, qa: st.qa, goNoGo: st.goNoGo,
        sessions: st.sessions, uploadNames: st.uploadNames, instructions: st.instructions, opens: toInputIST(st.opensAt), deadline: toInputIST(st.deadlineAt) }
    : { id: '', teamSubmits: true, acceptsFiles: true, acceptsLinks: true, acceptsText: true, qa: false, goNoGo: false, sessions: 'none', opens: toInputIST(opens), deadline: toInputIST(new Date(opens.getTime() + week)) };
  const title = st ? `Edit stage ${st.seq}` : `Add stage ${all.length + 1}`;
  return (
    <>
      <nav className="crumb xs page-crumb" aria-label="Breadcrumb"><Link href="/events">Events</Link> › <Link href={`/events/${id}`}>{e.name}</Link> › <b>{title}</b></nav>
      <div className="ph"><div><h1>{title}</h1><p>Stages run in order. Each one opens at or after the previous stage&apos;s deadline. Times are in IST.</p></div></div>
      <div style={{ maxWidth: 760 }}>
        <StageForm eventId={id} initial={initial} openLocked={!!st && stageState(st) !== 'upcoming'} cancelHref={`/events/${id}`} />
      </div>
    </>
  );
}
