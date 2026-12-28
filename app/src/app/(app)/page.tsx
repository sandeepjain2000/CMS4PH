import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { can, PERMISSIONS, ROLE_PERMISSIONS } from '@/lib/permissions';
import { fmt, ROLE_TITLE } from '@/lib/format';
import { hasAnyEvent } from '@/lib/events';
import { loadKpis, recentActivity, type Kpis } from '@/lib/dashboard';

// Home: what is ready for this person today. The organiser also gets a dashboard with the numbers that matter.
export default async function Home() {
  const u = await currentUser();
  if (!u) redirect('/login');
  const dash = u.role === 'organiser' ? await Promise.all([loadKpis(), recentActivity()]) : null;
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

  return (
    <>
      <div className="ph"><div><h1>Welcome, {u.name}</h1><p>Signed in as {u.role === 'admin' ? 'Super admin' : ROLE_TITLE[u.role]}.{u.participantCode && <> Your participant ID is <b>{u.participantCode}</b>. It identifies you on certificates.</>}</p></div></div>
      {dash && <Dashboard k={dash[0]} activity={dash[1]} />}
      <h2 className="h3 mt4">Ready to use</h2>
      <div className="cards mt2">
        {ready.map(r => (
          <Link key={r.href} href={r.href} className="card">
            <div className="b">{r.title}</div><p className="xs muted mt1">{r.desc}</p>
          </Link>))}
      </div>
      <section className="card mt4" aria-labelledby="h-access">
        <h2 className="h3" id="h-access">Your access</h2>
        {ROLE_PERMISSIONS[u.role].length
          ? <ul className="xs mt1" style={{ paddingLeft: 18, margin: '4px 0 0' }}>{ROLE_PERMISSIONS[u.role].map(p => <li key={p}>{PERMISSIONS[p]}</li>)}</ul>
          : <p className="xs mt1">No special permissions yet. Your features arrive with the next builds. Judges and sponsors do not use the discussion forum.</p>}
      </section>
    </>
  );
}

const Kpi = ({ n, label, href, warn }: { n: number; label: string; href?: string; warn?: boolean }) => {
  const body = <><div className="tnum" style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.1 }}>{n}</div><div className="xs muted mt1">{label}</div></>;
  const style = warn && n > 0 ? { borderColor: '#d97706' } : undefined;
  return href ? <Link href={href} className="card" style={{ textDecoration: 'none', ...style }}>{body}</Link> : <div className="card" style={style}>{body}</div>;
};

function Dashboard({ k, activity }: { k: Kpis; activity: Awaited<ReturnType<typeof recentActivity>> }) {
  const todo = [
    k.forumWaiting > 0 && { href: '/forum', text: `${k.forumWaiting} forum post${k.forumWaiting === 1 ? '' : 's'} waiting for approval` },
    k.sessionsNoLink > 0 && { href: '/events', text: `${k.sessionsNoLink} upcoming session${k.sessionsNoLink === 1 ? ' has' : 's have'} no Teams link yet (retried every morning)` },
    k.topicsWaiting > 0 && { href: '/events', text: `${k.topicsWaiting} team topic${k.topicsWaiting === 1 ? '' : 's'} waiting for a decision` },
    k.unverifiedFaculty > 0 && { href: '/admin/users?tab=faculty', text: `${k.unverifiedFaculty} faculty account${k.unverifiedFaculty === 1 ? '' : 's'} with a college not yet verified` },
    k.unverifiedStudents > 0 && { href: '/admin/users?tab=students', text: `${k.unverifiedStudents} student${k.unverifiedStudents === 1 ? '' : 's'} registered more than 2 days ago and never confirmed the email` },
    k.invited > 0 && { href: '/admin/users', text: `${k.invited} invited account${k.invited === 1 ? ' has' : 's have'} not chosen a password yet` },
  ].filter(Boolean) as { href: string; text: string }[];
  return (
    <section aria-labelledby="h-dash">
      <h2 className="h3" id="h-dash">Dashboard</h2>
      <div className="cards mt2">
        <Kpi n={k.eventsLive} label={`Live events (${k.eventsDraft} draft, ${k.eventsDone} finished)`} href="/events?status=live" />
        <Kpi n={k.students} label={`Students from ${k.colleges} college${k.colleges === 1 ? '' : 's'}`} href="/reports/teams" />
        <Kpi n={k.teams} label={`Teams (${k.teamsActive} still active)`} href="/reports/teams" />
        <Kpi n={k.judges} label="Judges" href="/admin/users?tab=judges" />
        <Kpi n={k.sessionsWeek} label="Sessions in the next 7 days" />
        <Kpi n={k.certificates} label="Certificates uploaded" />
      </div>
      <div className="split mt4">
        <div className="card" style={{ minWidth: 0 }}>
          <h3 className="h3">Needs your attention</h3>
          {todo.length ? <ul className="xs mt2" style={{ margin: 0, paddingLeft: 18 }}>{todo.map(x => <li key={x.text} style={{ marginBottom: 6 }}><Link href={x.href} className="ulink">{x.text}</Link></li>)}</ul>
            : <p className="xs muted mt2">Nothing is waiting. </p>}
        </div>
        <div className="card" style={{ minWidth: 0 }}>
          <div className="row between"><h3 className="h3">Latest activity</h3><Link href="/admin/audit" className="ulink xs">Audit trail</Link></div>
          {activity.length ? <ul className="xs mt2" style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>{activity.map((a, i) => (
            <li key={i} style={{ marginBottom: 6 }}><b>{a.actor ?? 'System'}</b> · {a.action}: {a.object}<div className="muted">{fmt(a.at)}</div></li>))}</ul>
            : <p className="xs muted mt2">No activity yet.</p>}
        </div>
      </div>
    </section>
  );
}