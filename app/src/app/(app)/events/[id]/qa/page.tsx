import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor, stagesOf } from '@/lib/events';
import { TICKET_LABEL, myTeam, ticketMessages, ticketsOf, teamWithMembers } from '@/lib/compete';
import { setTicketStatus } from '@/app/(app)/events/compete-actions';
import { TicketForm, TicketReply } from '@/components/compete-forms';
import { fmt } from '@/lib/format';
import { Empty } from '@/app/(app)/forum/ui';

export default async function QaPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const org = canManageEvents(u);
  const mine = await myTeam(id, u.id);
  const tickets = await ticketsOf(id, org || found.roles.includes('faculty') ? undefined : mine?.id);
  const teams = await teamWithMembers(id);
  const stages = await stagesOf(id);
  const msgs = await Promise.all(tickets.map(t => ticketMessages(t.id)));
  return (
    <>
      <div className="ph"><div><h1>Q&A tickets</h1><p>Private questions between the organiser and a team during a stage.</p></div></div>
      {org && <div className="mb4" style={{ marginBottom: 16 }}><TicketForm eventId={id} teams={teams} stages={stages.filter(x => x.qa)} /></div>}
      {tickets.length ? tickets.map((t, i) => (
        <section key={t.id} className="card mt3">
          <div className="row between wrap"><h2 className="h3">{t.subject}</h2><span className="badge s-pend">{TICKET_LABEL[t.status]}</span></div>
          <p className="xs muted">{teams.find(x => x.id === t.teamId)?.name} · {stages.find(x => x.id === t.stageId)?.name} · opened {fmt(t.createdAt)}</p>
          <ol className="xs mt2" style={{ paddingLeft: 18 }}>{msgs[i].map(m => <li key={m.id} style={{ marginBottom: 8 }}><b>{m.by}</b> · {fmt(m.at)}<div className="post-body">{m.body}</div></li>)}</ol>
          {t.status !== 'resolved' && <TicketReply eventId={id} ticketId={t.id} />}
          {org && (
            <form action={setTicketStatus} className="row mt2">
              <input type="hidden" name="eventId" value={id} /><input type="hidden" name="ticketId" value={t.id} />
              {t.status !== 'resolved' ? <button className="btn o sm" name="status" value="resolved">Mark resolved</button> : <button className="btn o sm" name="status" value="reopened">Reopen</button>}
            </form>
          )}
        </section>
      )) : <Empty title="No tickets" desc="When the organiser opens a question, it appears here." />}
    </>
  );
}
