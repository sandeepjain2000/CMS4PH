import Link from 'next/link';
import { redirect } from 'next/navigation';
import { asc, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import type { Role } from '@/db/schema';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { fmt, ROLE_TITLE } from '@/lib/format';
import { UserRow } from '@/components/admin-forms';
import { resendInvite, setAccountStatus } from '../actions';
import { setAffiliation } from '@/app/(app)/events/compete-actions';
import { startProxy } from '@/app/proxy-actions';

export const metadata = { title: 'Users and passwords' };

const TABS: [string, string, Role[]][] = [
  ['all', 'All', []], ['students', 'Students', ['participant']], ['faculty', 'Faculty', ['faculty']], ['judges', 'Judges', ['judge']],
  ['sponsors', 'Sponsors', ['sponsor']], ['staff', 'Organisers and admins', ['organiser', 'admin']],
];
const roleLabel = (r: Role) => (r === 'participant' ? 'Student' : r === 'admin' ? 'Super admin' : ROLE_TITLE[r]);

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await currentUser();
  if (!me) redirect('/login');
  if (!can(me, 'users.manage')) redirect('/');
  const { tab: asked } = await searchParams;
  const tab = TABS.find(t => t[0] === asked) ?? TABS[0];

  const all = await db().select({
    id: s.users.id, name: s.users.name, email: s.users.email, role: s.users.role, username: s.users.username, college: s.users.college, org: s.users.org,
    status: s.users.status, lastSignInAt: s.users.lastSignInAt, affiliationVerifiedAt: s.users.affiliationVerifiedAt, participantCode: s.users.participantCode, passwordChangedAt: s.users.passwordChangedAt, hasPassword: sql<boolean>`${s.users.passwordHash} is not null`, lockedUntil: s.users.lockedUntil,
  }).from(s.users).orderBy(asc(s.users.role), asc(s.users.name));
  const rows = tab[2].length ? all.filter(u => tab[2].includes(u.role)) : all;

  return (
    <>
      <div className="ph"><div><h1>Users and passwords</h1>
        <p>Every account in the system. Reset a password when someone forgets theirs, or disable an account to stop it signing in. Both sign the person out on every device.</p></div>
        <div className="acts"><Link className="btn p" href="/admin/users/import">Import from CSV</Link></div></div>
      <nav className="tabs" aria-label="Filter by role">
        {TABS.map(([k, l, roles]) => {
          const n = roles.length ? all.filter(u => roles.includes(u.role)).length : all.length;
          return <Link key={k} href={`/admin/users?tab=${k}`} className={'tab' + (tab[0] === k ? ' on' : '')} aria-current={tab[0] === k ? 'page' : undefined} style={{ textDecoration: 'none' }}>{l} {n}</Link>;
        })}
      </nav>
      <div className="tbl"><div className="tscroll"><table className="t">
        <thead><tr><th scope="col">Person</th><th scope="col">Role</th><th scope="col">Username</th><th scope="col">Status</th><th scope="col">Last sign-in</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{rows.map(u => {
          const cells = <>
            <td><b>{u.name}</b><div className="sub">{u.email}{u.participantCode && <> · ID <code>{u.participantCode}</code></>}</div></td>
            <td className="xs">{roleLabel(u.role)}{(u.college || u.org) && <div className="sub">{u.college || u.org}</div>}
              {u.role === 'faculty' && u.college && (
                <form action={setAffiliation} className="mt1">
                  <input type="hidden" name="userId" value={u.id} /><input type="hidden" name="verify" value={u.affiliationVerifiedAt ? 'no' : 'yes'} />
                  {u.affiliationVerifiedAt ? <span className="badge s-ok">College verified</span> : <span className="badge s-warn">College not verified</span>}{' '}
                  <button type="submit" className="ulink xs">{u.affiliationVerifiedAt ? 'Remove' : 'Verify'}<span className="sr-only"> college affiliation of {u.name}</span></button>
                </form>
              )}</td>
            <td><code>{u.username ?? '-'}</code></td>
            <td>{u.status === 'disabled' ? <span className="badge s-fail">Disabled</span> : u.status === 'invited' ? <span className="badge s-warn">Invited</span> : u.status === 'unverified' ? <span className="badge s-warn">Email not confirmed</span> : <span className="badge s-ok">Active</span>}
              {u.lockedUntil && u.lockedUntil > new Date() && <div className="sub">Locked until {fmt(u.lockedUntil)}</div>}
              {!u.hasPassword && u.status !== 'invited' && u.status !== 'unverified' && <div className="sub">No password</div>}</td>
            <td className="xs">{u.lastSignInAt ? fmt(u.lastSignInAt) : 'Never'}{u.passwordChangedAt && <div className="sub">Password set {fmt(u.passwordChangedAt)}</div>}</td>
          </>;
          if (u.id === me.id) return <tr key={u.id}>{cells}<td className="right"><div className="acts"><Link className="btn o sm" href="/account/password">Change your password</Link></div></td></tr>;
          const disable = (<>
            {u.role === 'faculty' && u.status === 'active' && can(me, 'users.proxy') && <form action={startProxy} className="inline"><input type="hidden" name="userId" value={u.id} /><button type="submit" className="btn o sm" title="Open the faculty member's account on their behalf">Sign in as<span className="sr-only"> {u.name}</span></button></form>}
            {u.status === 'invited' && <form action={resendInvite} className="inline"><input type="hidden" name="userId" value={u.id} /><button type="submit" className="btn o sm">Send invitation<span className="sr-only"> to {u.name}</span></button></form>}
            <form action={setAccountStatus} className="inline">
              <input type="hidden" name="userId" value={u.id} />
              <input type="hidden" name="status" value={u.status === 'disabled' ? 'active' : 'disabled'} />
              {/* Fixed width so Enable and Disable line up across rows */}
              <button type="submit" className={'btn sm ' + (u.status === 'disabled' ? 'o' : 'dg')} style={{ minWidth: 72, justifyContent: 'center' }}>{u.status === 'disabled' ? 'Enable' : 'Disable'}<span className="sr-only"> {u.name}</span></button>
            </form></>
          );
          return <UserRow key={u.id} userId={u.id} name={u.name} cells={cells} disable={disable} colSpan={6} />;
        })}
        </tbody>
      </table></div></div>
    </>
  );
}
