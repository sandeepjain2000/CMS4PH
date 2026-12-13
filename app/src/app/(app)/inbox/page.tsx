import { redirect } from 'next/navigation';
import Link from 'next/link';
import { currentUser } from '@/lib/session';
import { inboxOf } from '@/lib/compete';
import { markRead } from '@/app/(app)/events/compete-actions';
import { fmt } from '@/lib/format';
import { Empty } from '../forum/ui';

export const metadata = { title: 'Inbox' };

export default async function InboxPage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  const rows = await inboxOf(u.id);
  return (
    <>
      <div className="ph"><div><h1>Inbox</h1><p>Notices about your events, sessions and tickets.</p></div>
        <form action={markRead}><button className="btn o sm" type="submit">Mark all read</button></form></div>
      {rows.length ? (
        <div className="tbl"><table className="t"><thead><tr><th>Notice</th><th>When</th></tr></thead>
          <tbody>{rows.map(n => (
            <tr key={n.id}><td>{n.href ? <Link href={n.href}><b>{n.title}</b></Link> : <b>{n.title}</b>}
              {n.body && <div className="sub">{n.body}</div>}{!n.read && <span className="badge s-warn">New</span>}</td>
              <td className="xs">{fmt(n.at)}</td></tr>
          ))}</tbody></table></div>
      ) : <Empty title="Inbox is empty" />}
    </>
  );
}
