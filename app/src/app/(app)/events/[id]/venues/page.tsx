import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor } from '@/lib/events';
import { venuesOf } from '@/lib/compete';
import { deleteVenue } from '@/app/(app)/events/compete-actions';
import { VenueForm } from '@/components/compete-forms';
import { fmt } from '@/lib/format';
import { Empty } from '@/app/(app)/forum/ui';

export default async function VenuesPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const canAdd = canManageEvents(u) || found.roles.includes('faculty');
  const rows = await venuesOf(id);
  return (
    <>
      <div className="ph"><div><h1>Venues</h1><p>Address and a Google Maps link so participants and judges can find the place.</p></div></div>
      {rows.length ? rows.map(v => (
        <section key={v.id} className="card mt3">
          <h2 className="h3">{v.label}</h2>
          <p className="xs mt1">{v.address}</p>
          <div className="row wrap g2 mt1">
            {v.maps && <a className="ulink xs" href={v.maps} target="_blank" rel="noreferrer">Open in Google Maps ↗</a>}
            <span className="xxs muted">Added by {v.by} · {fmt(v.at)}</span>
            {canAdd && <form action={deleteVenue}><input type="hidden" name="eventId" value={id} /><input type="hidden" name="venueId" value={v.id} /><button className="ulink xs">Remove</button></form>}
          </div>
        </section>
      )) : <Empty title="No venue yet" desc="Add the address and a Maps link." />}
      {canAdd && <div className="mt4"><VenueForm eventId={id} /></div>}
    </>
  );
}
