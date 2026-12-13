import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor } from '@/lib/events';
import { myTeam, payoutsOf, teamWithMembers } from '@/lib/compete';
import { PayoutForm, PrizeForm } from '@/components/compete-forms';
import { Empty } from '@/app/(app)/forum/ui';

export default async function PrizesPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const org = canManageEvents(u);
  const e = found.event;
  const teams = await teamWithMembers(id);
  const pays = await payoutsOf(id);
  const mine = await myTeam(id, u.id);
  const myPay = mine && pays.find(p => p.teamId === mine.id);
  return (
    <>
      <div className="ph"><div><h1>Prizes</h1><p>Cash amounts are set by the organiser. After results are disclosed, winning team leads provide a Google Pay number.</p></div></div>
      {org && <PrizeForm eventId={id} e={e} />}
      {!e.prizeEnabled && !org && <Empty title="No cash prizes for this event" />}
      {e.prizeEnabled && (
        <section className="card mt4">
          <h2 className="h3">Amounts (INR)</h2>
          <dl className="facts xs mt2"><dt>Winner</dt><dd>{e.prizeWinner}</dd><dt>Runner-up</dt><dd>{e.prizeRunnerUp}</dd><dt>Finalist</dt><dd>{e.prizeFinalist}</dd></dl>
        </section>
      )}
      {org && pays.length > 0 && (
        <div className="tbl mt4"><table className="t"><thead><tr><th>Team</th><th>Award</th><th>Amount</th><th>Payout</th></tr></thead>
          <tbody>{pays.map(p => <tr key={p.teamId}><td>{teams.find(t => t.id === p.teamId)?.name}</td><td>{p.award}</td><td>{p.amount}</td><td className="xs">{p.status}{p.gpay ? ` · ${p.gpay}` : ''}</td></tr>)}</tbody>
        </table></div>
      )}
      {e.status === 'disclosed' && myPay && myPay.status !== 'provided' && mine?.leadId === u.id && (
        <div className="mt4"><PayoutForm eventId={id} teamId={mine.id} /></div>
      )}
    </>
  );
}
