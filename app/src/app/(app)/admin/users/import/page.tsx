import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { isMailConfigured } from '@/lib/mail';
import { ImportForm } from '@/components/admin-forms';

export const metadata = { title: 'Import users' };
export const maxDuration = 60;

export default async function ImportUsersPage() {
  const me = await currentUser();
  if (!me) redirect('/login');
  if (!can(me, 'users.manage')) redirect('/');
  return (
    <>
      <div className="ph"><div><h1>Import users</h1>
        <p>Create many accounts from one CSV file. Each person gets an email with a link to choose their own password.</p></div>
        <div className="acts"><Link className="btn o" href="/admin/users">Back to users</Link></div></div>
      <section className="card" style={{ maxWidth: 760 }}>
        <h2 style={{ fontSize: 16 }}>The file</h2>
        <p className="xs mt2">The first row names the columns. Use these four, in any order:</p>
        <div className="tbl mt2"><table className="t">
          <thead><tr><th scope="col">name</th><th scope="col">email</th><th scope="col">role</th><th scope="col">college</th></tr></thead>
          <tbody>
            <tr><td>Asha Rao</td><td>asha@example.edu</td><td>student</td><td>Westbridge Institute of Technology</td></tr>
            <tr><td>Dr. Mehta</td><td>mehta@example.edu</td><td>faculty</td><td>Northfield College of Engineering</td></tr>
          </tbody>
        </table></div>
        <ul className="xs mt3" style={{ paddingLeft: 20 }}>
          <li>Roles: student, faculty, judge, sponsor, organiser, admin. For a sponsor, the college column holds the company.</li>
          <li>College is required for students and faculty. Up to 300 people at a time.</li>
          <li>An email that already has an account is skipped. The other rows still go through.</li>
        </ul>
        <p className="mt3"><a className="ulink xs" href="data:text/csv;charset=utf-8,name%2Cemail%2Crole%2Ccollege%0AAsha%20Rao%2Casha%40example.edu%2Cstudent%2CWestbridge%20Institute%20of%20Technology%0A" download="users-template.csv">Download a template file</a></p>
        <ImportForm mailReady={isMailConfigured()} />
      </section>
    </>
  );
}
