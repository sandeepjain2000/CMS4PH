import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { CollegeForm } from '@/components/college-admin';

export const metadata = { title: 'Add college' };

export default async function NewCollegePage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'users.manage') && !can(u, 'system.settings')) redirect('/');
  return (
    <>
      <nav className="crumb xs page-crumb" aria-label="Breadcrumb"><Link href="/admin/colleges">Colleges</Link> › <b>Add college</b></nav>
      <div className="ph"><div><h1>Add college</h1><p>The contact email identifies the record and cannot be changed later. The college gets its own registration link as soon as it is saved.</p></div></div>
      <section className="card"><CollegeForm /></section>
    </>
  );
}
