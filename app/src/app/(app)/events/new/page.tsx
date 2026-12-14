import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { accountsWithRole, canManageEvents, facultyAccounts } from '@/lib/events';
import { EventForm } from '@/components/event-forms';

export const metadata = { title: 'Create event' };

export default async function NewEventPage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!canManageEvents(u)) redirect('/events');
  return (
    <>
      <nav className="crumb xs page-crumb" aria-label="Breadcrumb"><Link href="/events">Events</Link> › <b>Create event</b></nav>
      <div className="ph"><div><h1>Create event</h1><p>The event starts as a draft. Only you can see it until you add stages and publish it.</p></div></div>
      <div style={{ maxWidth: 760 }}>
        <EventForm cancelHref="/events" modeLocked={false} facultyList={await facultyAccounts()}
          judgeList={await accountsWithRole('judge')} sponsorList={await accountsWithRole('sponsor')}
          initial={{ id: '', mode: 'team', capacity: 100, teamMin: 2, teamMax: 4, judgesNeeded: 1, selfRegistration: true, faculty: [], judges: [], sponsors: [],
            contactName: u.name, contactEmail: u.email }} />
      </div>
    </>
  );
}
