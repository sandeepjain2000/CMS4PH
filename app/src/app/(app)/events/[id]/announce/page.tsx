import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor } from '@/lib/events';
import { announcementsOf } from '@/lib/compete';
import { AnnounceForm } from '@/components/compete-forms';
import { fmt } from '@/lib/format';
import { Empty } from '@/app/(app)/forum/ui';

export default async function AnnouncePage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const org = canManageEvents(u);
  const rows = await announcementsOf(id);
  return (
    <>
      <div className="ph"><div><h1>Announcements</h1><p>The organiser posts updates for everyone on this event.</p></div></div>
      {org && <AnnounceForm eventId={id} />}
      {rows.length ? rows.map(r => (
        <section key={r.id} className="card mt3"><h2 className="h3">{r.title}</h2><p className="xs muted">{r.by} · {fmt(r.at)}</p><p className="xs mt2 post-body">{r.body}</p></section>
      )) : <Empty title="No announcements" />}
    </>
  );
}
