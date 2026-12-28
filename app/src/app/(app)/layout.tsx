import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser, getProxy, hadSessionCookie } from '@/lib/session';
import { endProxy } from '@/app/proxy-actions';
import { pendingCount } from '@/lib/forum';
import { can } from '@/lib/permissions';
import { initials, ROLE_TITLE } from '@/lib/format';
import { signOut } from '@/app/auth-actions';
import { NavLink } from '@/components/nav-link';
import { MobileNav } from '@/components/mobile-nav';
import { hasAnyEvent } from '@/lib/events';
import { unreadCount } from '@/lib/compete';

// Signed-in shell: sidebar and header, as in the wireframe. Menu items follow the user's permissions.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await currentUser();
  if (!u) redirect((await hadSessionCookie()) ? '/login?notice=expired' : '/login');
  const waiting = can(u, 'forum.moderate') ? await pendingCount() : 0;
  const unread = await unreadCount(u.id);
  const roleName = u.role === 'admin' ? 'Super admin' : ROLE_TITLE[u.role];
  const system = can(u, 'users.manage') || can(u, 'system.settings') || can(u, 'audit.view');
  const showEvents = await hasAnyEvent(u);
  const proxy = await getProxy();
  return (
    <>
      <a className="skip" href="#view">Skip to content</a>
      <div className="app">
        <aside className="sb" id="sidebar" aria-label="Main navigation">
          <div className="brand"><span className="logo" aria-hidden="true">CM</span><span>Competitions<small>{roleName}</small></span></div>
          <nav aria-label="Pages">
            <div className="navg">
              <NavLink href="/" exact>Home</NavLink>
              {u.role === 'sponsor' && <NavLink href="/sponsor">Sponsor home</NavLink>}
              {showEvents && <NavLink href="/events">{can(u, 'events.manage') ? 'Events' : 'My events'}</NavLink>}
              {can(u, 'reports.view') && <NavLink href="/reports/teams">Teams and members</NavLink>}
              {can(u, 'forum.use') && <NavLink href="/forum" count={waiting} countLabel="waiting for approval">Discussion forum</NavLink>}
              <NavLink href="/inbox" count={unread} countLabel="unread">Inbox</NavLink>
              {(u.role === 'faculty' || u.role === 'organiser') && <NavLink href="/colleges">{u.role === 'faculty' ? 'My college' : 'College'}</NavLink>}
            </div>
            {system && <>
              <div className="lbl">System</div>
              <div className="navg">
                {can(u, 'users.manage') && <NavLink href="/admin/users">Users and passwords</NavLink>}
                {(can(u, 'users.manage') || can(u, 'system.settings')) && <NavLink href="/admin/colleges">Colleges</NavLink>}
                {can(u, 'audit.view') && <NavLink href="/admin/audit">Audit trail</NavLink>}
                {can(u, 'system.settings') && <NavLink href="/admin/integrations">Integrations</NavLink>}
                {can(u, 'system.settings') && <NavLink href="/admin/settings">System settings</NavLink>}
              </div>
            </>}
          </nav>
          <div className="foot">
            {can(u, 'events.manage') && <NavLink href="/account/reminders">Session reminders</NavLink>}
            <NavLink href="/account/profile">My profile</NavLink>
            <NavLink href="/account/password">Change password</NavLink>
            <NavLink href="/privacy">Privacy policy</NavLink>
            <form action={signOut}><button type="submit" className="it"><span className="nl">Sign out</span></button></form>
          </div>
        </aside>
        <div className="mn">
          {proxy && (
            <div className="proxy-banner" role="status">
              <span>You are signed in as <b>{u.name}</b> ({roleName}{u.college ? `, ${u.college}` : ''}) on behalf of {proxy.organiser.name}. Everything you do is recorded with your name.</span>
              <form action={endProxy}><button type="submit" className="btn sm">Return to my account</button></form>
            </div>
          )}
          <header className="hd">
            <MobileNav />
            <Link href="/" className="b hd-title">Competition Management System</Link>
            <span className="sp" />
            <span className="qa-env">QA environment</span>
            <span className="xs hd-name" aria-hidden="true">{u.name} · {roleName}{u.participantCode ? ` · ${u.participantCode}` : ''}</span>
            <span className="av" role="img" aria-label={`Signed in as ${u.name}, ${roleName}`}>{initials(u.name)}</span>
          </header>
          <main className="ct" id="view" tabIndex={-1}>{children}</main>
        </div>
      </div>
    </>
  );
}
