import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor, membersOf } from '@/lib/events';
import { TEAM_BADGE, TOPIC_LABEL, teamWithMembers } from '@/lib/compete';
import { setTeamStatus, setTopicStatus } from '@/app/(app)/events/compete-actions';
import { TeamForm } from '@/components/compete-forms';
import { Empty } from '@/app/(app)/forum/ui';

export default async function TeamsPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const org = canManageEvents(u);
  const teams = await teamWithMembers(id);
  const people = org ? await membersOf(id, ['participant']).catch(async () => {
    const { db, schema: s } = await import('@/db');
    const { eq, and, ne, asc } = await import('drizzle-orm');
    return db().select({ id: s.users.id, name: s.users.name }).from(s.users).where(and(eq(s.users.role, 'participant'), ne(s.users.status, 'disabled'))).orderBy(asc(s.users.name));
  }) : [];
  const extra = org ? (await (async () => {
    const { db, schema: s } = await import('@/db');
    const { eq, and, ne, asc } = await import('drizzle-orm');
    return db().select({ id: s.users.id, name: s.users.name }).from(s.users).where(and(eq(s.users.role, 'participant'), ne(s.users.status, 'disabled'))).orderBy(asc(s.users.name));
  })()) : [];
  return (
    <>
      <div className="ph"><div><h1>Teams</h1><p>{org ? 'Register teams, approve topics and close participation when a deadline is missed.' : 'Teams in this event.'}</p></div></div>
      {teams.length ? (
        <div className="tbl"><table className="t">
          <thead><tr><th>Team</th><th>Members</th><th>Topic</th><th>Status</th>{org ? <th></th> : null}</tr></thead>
          <tbody>{teams.map(t => (
            <tr key={t.id}>
              <td><Link href={`/events/${id}/teams/${t.id}`}><b>{t.name}</b></Link><div className="sub">Lead: {t.members.find(m => m.id === t.leadId)?.name ?? t.leadId}</div></td>
              <td className="xs">{t.members.map(m => m.name).join(', ')}</td>
              <td className="xs">{t.topic || '—'}<div className="sub">{TOPIC_LABEL[t.topicStatus]}{t.topicNote ? ` · ${t.topicNote}` : ''}</div>
                {org && t.topicStatus === 'pending' && (
                  <form action={setTopicStatus} className="row wrap mt1" style={{ gap: 6 }}>
                    <input type="hidden" name="eventId" value={id} /><input type="hidden" name="teamId" value={t.id} />
                    <button className="btn p sm" name="topicStatus" value="approved">Approve</button>
                    <input className="in sm" name="topicNote" placeholder="Reason if it needs a change" />
                    <button className="btn o sm" name="topicStatus" value="change">Needs a change</button>
                  </form>
                )}
              </td>
              <td><span className={'badge ' + TEAM_BADGE[t.status]}>{t.status}</span></td>
              {org && <td className="right"><form action={setTeamStatus} className="col" style={{ gap: 6, alignItems: 'flex-end' }}>
                <input type="hidden" name="eventId" value={id} /><input type="hidden" name="teamId" value={t.id} />
                <select className="in sm" name="status" defaultValue={t.status}><option value="active">Active</option><option value="closed">Closed</option><option value="eliminated">Eliminated</option></select>
                <input className="in sm" name="closedReason" defaultValue={t.closedReason ?? ''} placeholder="Reason (optional)" maxLength={300} aria-label="Reason for status change" />
                <button className="btn o sm" type="submit">Update</button></form></td>}
            </tr>
          ))}</tbody>
        </table></div>
      ) : <Empty title="No teams yet" desc={org ? 'Add a team below.' : 'The organiser has not added teams yet.'} />}
      {org && <div className="mt4"><TeamForm eventId={id} people={extra.length ? extra : people.map(p => ({ id: p.id, name: p.name }))} /></div>}
    </>
  );
}
