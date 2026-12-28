import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { CollegeForm, ReplaceEmailForm, RowAction } from '@/components/college-admin';
import { disableCollege } from '../../../college-actions';

export const metadata = { title: 'Edit college' };

export default async function EditCollegePage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'users.manage') && !can(u, 'system.settings')) redirect('/');
  const { id } = await params;
  const [c] = await db().select().from(s.colleges).where(eq(s.colleges.id, id)).limit(1);
  if (!c) notFound();
  if (c.disabledAt) redirect(`/admin/colleges/${c.id}`);
  return (
    <>
      <nav className="crumb xs page-crumb" aria-label="Breadcrumb"><Link href="/admin/colleges">Colleges</Link> › <Link href={`/admin/colleges/${c.id}`}>{c.name}</Link> › <b>Edit</b></nav>
      <div className="ph"><div><h1>Edit college</h1><p>The college name, the contact person and the address details can be changed. The contact email cannot.</p></div></div>
      <section className="card"><CollegeForm initial={{ id: c.id, name: c.name, shortName: c.shortName, contactName: c.contactName, contactEmail: c.contactEmail, address: c.address, city: c.city, state: c.state, pin: c.pin, maps: c.maps, guides: c.guides }} /></section>

      {c.contactEmail && (
        <section className="card mt4" id="replace" aria-labelledby="h-replace" style={{ maxWidth: 640 }}>
          <h2 className="h3" id="h-replace">The email is wrong?</h2>
          <p className="xs muted mt1">An email cannot be edited, because it identifies the record. Enter the correct one: a <b>new record</b> is made with the same details and a new registration link, and <b>this record is disabled</b>. A disabled record is kept, not deleted, but its link stops working and it receives no emails. Students already registered stay with the college.</p>
          <div className="mt2"><ReplaceEmailForm collegeId={c.id} current={c.contactEmail} /></div>
        </section>
      )}

      <section className="card mt4" aria-labelledby="h-disable" style={{ maxWidth: 640 }}>
        <h2 className="h3" id="h-disable">Disable this record</h2>
        <p className="xs muted mt1">Use this when the college should not be used at all and there is no corrected email to enter. The record is kept. You can enable it again later, if no active college uses the same name or email.</p>
        <div className="mt2"><RowAction action={disableCollege} collegeId={c.id} label="Disable this college" busy="Disabling…" className="btn dg sm" confirmText={`Disable ${c.name}? Its link stops working and it gets no emails. The record is kept.`} /></div>
      </section>
    </>
  );
}
