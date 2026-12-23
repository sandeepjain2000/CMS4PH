import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { can, PERMISSIONS, ROLE_PERMISSIONS } from '@/lib/permissions';
import { ROLE_TITLE } from '@/lib/format';
import { hasAnyEvent } from '@/lib/events';

// Home: what is ready for this person today, and what is still to be built
export default async function Home() {
  const u = await currentUser();
  if (!u) redirect('/login');
  const ready = [
    u.role === 'sponsor' && { href: '/sponsor', title: 'Sponsor home', desc: 'The events you sponsor, their prizes and the winners once results are disclosed.' },
    u.role === 'faculty' && { href: '/colleges', title: 'My college', desc: 'Your students, their teams and sessions across every event, with a CSV export.' },
    can(u, 'events.manage') && { href: '/events', title: 'Events', desc: 'Create events, add their stages, publish them and move them through closure.' },
    !can(u, 'events.manage') && (await hasAnyEvent(u)) && { href: '/events', title: 'My events', desc: 'The events you take part in, with their stages and deadlines.' },
    can(u, 'forum.use') && { href: '/forum', title: 'Discussion forum', desc: can(u, 'forum.moderate') ? 'Approve or reject questions and replies, and answer them.' : 'Ask the organisers a question and read published answers.' },
    can(u, 'users.manage') && { href: '/admin/users', title: 'Users and passwords', desc: 'See every account, reset a password, disable or enable an account.' },
    can(u, 'system.settings') && { href: '/admin/settings', title: 'System settings', desc: 'Demo accounts on the sign-in page, restore demo passwords, who can do what.' },
    (can(u, 'users.manage') || can(u, 'system.settings')) && { href: '/admin/colleges', title: 'Colleges', desc: 'Participating colleges and their addresses.' },
    (can(u, 'users.manage') || can(u, 'system.settings')) && { href: '/admin/audit', title: 'Audit log', desc: 'Who did what, including email and Teams meeting creates.' },
    can(u, 'system.settings') && { href: '/admin/integrations', title: 'Integrations', desc: 'PlacementHub flags, ZeptoMail, Microsoft Teams, AI placeholder.' },
    { href: '/inbox', title: 'Inbox', desc: 'Notices about events, tickets and meetings.' },
    { href: '/account/password', title: 'Change password', desc: 'Choose a new password for your own account.' },
  ].filter(Boolean) as { href: string; title: string; desc: string }[];

  const next: Record<string, string> = {
    organiser: 'PlacementHub SSO and live AI assistance.',
    admin: 'PlacementHub SSO and pushing disclosed results back. AI assistance is a flag only.',
    participant: 'Your PlacementHub profile, once PlacementHub sign-in is connected.',
    faculty: 'Student profiles from PlacementHub. Your students, teams, the session schedule across events and the export are on My college.',
    judge: 'You get an email when booking opens, when a team is given your slot, the day before each session and when the finals start.',
    sponsor: 'Branding and a lead list of participants. Your events, prizes and winners are on Sponsor home.',
  };

  return (
    <>
      <div className="ph"><div><h1>Welcome, {u.name}</h1><p>Signed in as {u.role === 'admin' ? 'Super admin' : ROLE_TITLE[u.role]}.{u.participantCode && <> Your participant ID is <b>{u.participantCode}</b>. It identifies you on certificates.</>}</p></div></div>
      <h2 className="h3">Ready to use</h2>
      <div className="cards mt2">
        {ready.map(r => (
          <Link key={r.href} href={r.href} className="card">
            <div className="b">{r.title}</div><p className="xs muted mt1">{r.desc}</p>
          </Link>))}
      </div>
      <section className="card mt4" aria-labelledby="h-next">
        <h2 className="h3" id="h-next">Coming next for you</h2>
        <p className="xs mt1">{next[u.role]}</p>
      </section>
      <section className="card mt4" aria-labelledby="h-access">
        <h2 className="h3" id="h-access">Your access</h2>
        {ROLE_PERMISSIONS[u.role].length
          ? <ul className="xs mt1" style={{ paddingLeft: 18, margin: '4px 0 0' }}>{ROLE_PERMISSIONS[u.role].map(p => <li key={p}>{PERMISSIONS[p]}</li>)}</ul>
          : <p className="xs mt1">No special permissions yet. Your features arrive with the next builds. Judges and sponsors do not use the discussion forum.</p>}
      </section>
    </>
  );
}
