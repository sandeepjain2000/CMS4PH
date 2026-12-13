import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor } from '@/lib/events';
import { EventNav } from '@/components/event-nav';

export default async function EventLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  return (
    <>
      <EventNav event={found.event} org={canManageEvents(u)} roles={found.roles} />
      {children}
    </>
  );
}
