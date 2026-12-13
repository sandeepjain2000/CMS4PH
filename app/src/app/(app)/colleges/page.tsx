import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { collegesAll } from '@/lib/compete';
import { verifyCollege } from '@/app/(app)/events/compete-actions';
import { fmt } from '@/lib/format';

export const metadata = { title: 'My college' };

export default async function FacultyCollegesPage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (u.role !== 'faculty' && u.role !== 'organiser' && u.role !== 'admin') redirect('/');
  const rows = await collegesAll();
  const mine = u.college ? rows.filter(c => c.name === u.college) : rows;
  return (
    <>
      <div className="ph"><div><h1>College address</h1><p>Confirm the address used for venues and certificates.</p></div></div>
      {mine.map(c => (
        <section key={c.id} className="card mt3">
          <h2 className="h3">{c.name}</h2>
          <p className="xs mt1">{c.address}<br />{[c.city, c.state, c.pin].filter(Boolean).join(', ')}</p>
          {c.maps && <p className="xs mt1"><a className="ulink" href={c.maps} target="_blank" rel="noreferrer">Maps</a></p>}
          <p className="xs muted mt1">{c.verifiedAt ? `Verified ${fmt(c.verifiedAt)}` : 'Not verified yet.'}</p>
          {u.role === 'faculty' && u.college === c.name && (
            <form action={verifyCollege} className="mt2"><input type="hidden" name="id" value={c.id} /><button className="btn p sm">Confirm this address</button></form>
          )}
        </section>
      ))}
    </>
  );
}
