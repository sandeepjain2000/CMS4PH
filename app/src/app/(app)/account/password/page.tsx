import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { fmt } from '@/lib/format';
import { ChangePasswordForm } from '@/components/admin-forms';

export const metadata = { title: 'Change password' };

export default async function ChangePasswordPage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  return (
    <>
      <div className="ph"><div><h1>Change password</h1>
        <p>For {u.name}{u.username ? ` (${u.username})` : ''}. Last changed: {u.passwordChangedAt ? fmt(u.passwordChangedAt) : 'never'}.</p></div></div>
      <div style={{ maxWidth: 480 }}><ChangePasswordForm /></div>
    </>
  );
}
