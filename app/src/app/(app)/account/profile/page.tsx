import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { roleLabel } from '@/lib/format';
import { ProfileForm } from '@/components/admin-forms';

export const metadata = { title: 'My profile' };

export default async function ProfilePage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  return (
    <>
      <div className="ph"><div><h1>My profile</h1><p>Your name as it appears to the organiser, judges and on certificates.</p></div></div>
      <div style={{ maxWidth: 480 }}>
        <ProfileForm name={u.name} />
        <dl className="xs mt4 facts">
          <dt>Email</dt><dd>{u.email}</dd>
          <dt>Role</dt><dd>{roleLabel(u.role)}</dd>
          {(u.college || u.org) && <><dt>{u.role === 'sponsor' ? 'Organisation' : 'College'}</dt><dd>{u.college || u.org}</dd></>}
          {u.participantCode && <><dt>Participant ID</dt><dd><code>{u.participantCode}</code></dd></>}
        </dl>
        <p className="xs muted mt2">To change your email, role or college, ask the organiser.</p>
      </div>
    </>
  );
}
