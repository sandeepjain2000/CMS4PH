import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { accountsWithRole, canManageEvents, facultyAccounts, getEventFor, isEditable, membersOf } from '@/lib/events';
import { EventForm } from '@/components/event-forms';

export const metadata = { title: 'Edit event' };

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  if (!canManageEvents(u)) redirect(`/events/${id}`);
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const { event: e } = found;
  if (!isEditable(e)) redirect(`/events/${id}`);
  const [faculty, students, judges, sponsors] = await Promise.all([membersOf(id, ['faculty']), membersOf(id, ['participant']), membersOf(id, ['judge']), membersOf(id, ['sponsor'])]);
  return (
    <>
      <nav className="crumb xs page-crumb" aria-label="Breadcrumb"><Link href="/events">Events</Link> › <Link href={`/events/${id}`}>{e.name}</Link> › <b>Edit</b></nav>
      <div className="ph"><div><h1>Edit event</h1><p>{e.name}</p></div></div>
      <div style={{ maxWidth: 760 }}>
        <EventForm cancelHref={`/events/${id}`} modeLocked={students.length > 0} facultyList={await facultyAccounts()}
          judgeList={await accountsWithRole('judge')} sponsorList={await accountsWithRole('sponsor')}
          initial={{
            id: e.id, name: e.name, description: e.description, mode: e.mode, capacity: e.capacity, teamMin: e.teamMin, teamMax: e.teamMax, judgesNeeded: e.judgesNeeded,
            startsOn: e.startsOn, endsOn: e.endsOn, selfRegistration: e.selfRegistration, sponsor: e.sponsor, rules: e.rules,
            contactName: e.contactName, contactEmail: e.contactEmail, contactPhone: e.contactPhone, contactHours: e.contactHours, faculty: faculty.map(f => f.id),
            judges: judges.map(j => j.id), sponsors: sponsors.map(x => x.id),
          }} />
      </div>
    </>
  );
}
