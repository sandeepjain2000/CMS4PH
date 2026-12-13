import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { collegesAll } from '@/lib/compete';
import { CollegeForm } from '@/components/compete-forms';
import { fmt } from '@/lib/format';

export const metadata = { title: 'Colleges' };

export default async function CollegesPage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'users.manage') && !can(u, 'system.settings')) redirect('/');
  const rows = await collegesAll();
  return (
    <>
      <div className="ph"><div><h1>Colleges</h1><p>Participating colleges. Faculty confirm their own college address.</p></div></div>
      <div className="tbl"><table className="t"><thead><tr><th>College</th><th>Place</th><th>Verified</th></tr></thead>
        <tbody>{rows.map(c => (
          <tr key={c.id}><td><b>{c.name}</b>{c.shortName && <div className="sub">{c.shortName}</div>}<div className="sub">{c.address}</div></td>
            <td className="xs">{[c.city, c.state, c.pin].filter(Boolean).join(', ')}{c.maps && <div><a className="ulink" href={c.maps} target="_blank" rel="noreferrer">Maps</a></div>}</td>
            <td className="xs">{c.verifiedAt ? fmt(c.verifiedAt) : 'Not yet'}</td></tr>
        ))}</tbody></table></div>
      <div className="mt4"><CollegeForm /></div>
    </>
  );
}
