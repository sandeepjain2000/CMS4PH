import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { auditAll } from '@/lib/compete';
import { fmt } from '@/lib/format';
import { Empty } from '../../forum/ui';

export const metadata = { title: 'Audit log' };

export default async function AuditPage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'users.manage') && !can(u, 'system.settings')) redirect('/');
  const rows = await auditAll(120);
  return (
    <>
      <div className="ph"><div><h1>Audit log</h1><p>Who did what. Email sends also appear here.</p></div></div>
      {rows.length ? (
        <div className="tbl"><table className="t"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Object</th></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.id}><td className="xs">{fmt(r.at)}</td><td className="xs">{r.who ?? 'System'}</td><td>{r.action}<div className="sub">{r.note}</div></td><td className="xs">{r.object}</td></tr>
          ))}</tbody></table></div>
      ) : <Empty title="Nothing recorded yet" />}
    </>
  );
}
