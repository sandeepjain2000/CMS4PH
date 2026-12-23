import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { and, eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor } from '@/lib/events';
import { collegesOfEvent, hasNamesake, rosterOf } from '@/lib/certificates';
import { downloadName } from '@/lib/certificate-names';
import { fmt } from '@/lib/format';
import { CertificateBulk, CertificateRowUpload } from '@/components/certificate-upload';
import { Empty } from '@/app/(app)/forum/ui';

export const metadata = { title: 'Certificates' };

const kb = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const typeName = (key: string) => (key.split('.').pop() ?? '').toUpperCase();

export default async function CertificatesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ college?: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const { college: asked } = await searchParams;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const e = found.event;

  /* ---------------- organiser: one college at a time ---------------- */
  if (canManageEvents(u)) {
    if (e.status === 'draft') return <Empty title="Publish the event first" desc="Certificates can be uploaded once participants can join." />;
    const colleges = await collegesOfEvent(id);
    if (!colleges.length) return <Empty title="No participants yet" desc="Certificates are uploaded for the participants of the event." />;
    const wanted = asked !== undefined ? asked : (colleges[0].college ?? '');
    const sel = colleges.find(c => (c.college ?? '') === wanted) ?? colleges[0];
    const college = sel.college ?? '', label = college || 'participants with no college';
    const roster = await rosterOf(id, college);
    const done = roster.filter(r => r.cert).length;
    return (
      <>
        <div className="ph"><div><h1>Certificates</h1><p>Upload a certificate for each participant, one college at a time. Participants get an email and can preview and download it.</p></div></div>
        <nav className="tabs" aria-label="College">
          {colleges.map(c => {
            const v = c.college ?? '';
            return <Link key={v || 'none'} href={`/events/${id}/certificates?college=${encodeURIComponent(v)}`} className={'tab' + (v === college ? ' on' : '')} aria-current={v === college ? 'page' : undefined} style={{ textDecoration: 'none' }}>
              {v || 'No college'} <span className="sub">{c.withCert}/{c.total}</span></Link>;
          })}
        </nav>
        <CertificateBulk key={college} eventId={id} college={college} collegeLabel={label} />
        <section className="mt4" aria-labelledby="h-roster">
          <h2 className="h3" id="h-roster">Participants of {label}: {done} of {roster.length} have a certificate</h2>
          <div className="tbl mt2"><div className="tscroll"><table className="t">
            <thead><tr><th scope="col">Participant</th><th scope="col">File name to use</th><th scope="col">Certificate</th><th scope="col"><span className="sr-only">Upload</span></th></tr></thead>
            <tbody>{roster.map(r => (
              <tr key={r.id}>
                <td className="xs"><b>{r.name}</b><div className="sub"><code>{r.code}</code>{r.namesake && ' · has a namesake'}</div></td>
                <td className="xs">{r.expected ? <><code>{r.expected}.pdf</code><div className="sub">or .png / .jpg{r.namesake ? '. The ID is needed because of the namesake.' : ''}</div></>
                  : <span className="muted">No last name: upload from this row</span>}</td>
                <td className="xs">{r.cert ? (
                  <div className="row" style={{ gap: 10, alignItems: 'center' }}>
                    {r.cert.thumbKey
                      ? <a href={`/api/certificates/${r.cert.id}?v=view`} target="_blank" rel="noreferrer"><img src={`/api/certificates/${r.cert.id}?v=thumb&t=${r.cert.uploadedAt.getTime()}`} alt={`Certificate preview for ${r.name}`} width={72} loading="lazy" style={{ border: '1px solid var(--line, #e5e7eb)', borderRadius: 4, display: 'block', height: 'auto' }} /></a>
                      : <span className="badge s-pend">{typeName(r.cert.fileKey)}</span>}
                    <div>Uploaded {fmt(r.cert.uploadedAt)}<div className="sub">{r.cert.fileName} · {kb(r.cert.size)}</div>
                      <a className="ulink" href={`/api/certificates/${r.cert.id}?v=download`}>Download</a></div>
                  </div>) : <span className="badge s-warn">Not uploaded</span>}</td>
                <td className="right"><CertificateRowUpload eventId={id} userId={r.id} name={r.name} has={!!r.cert} /></td>
              </tr>))}
            </tbody></table></div></div>
        </section>
      </>
    );
  }

  /* ---------------- participant: their own certificate ---------------- */
  if (!found.roles.includes('participant')) redirect(`/events/${id}`);
  const [c] = await db().select().from(s.certificates).where(and(eq(s.certificates.eventId, id), eq(s.certificates.userId, u.id))).limit(1);
  const fileName = c ? downloadName(u.name, u.participantCode, await hasNamesake(id, u), c.fileKey.split('.').pop() ?? 'pdf') : '';
  return (
    <>
      <div className="ph"><div><h1>Your certificate</h1><p>{e.name}</p></div></div>
      <section className="card" aria-labelledby="h-mine">
        <h2 className="h3" id="h-mine">{u.name}</h2>
        <p className="xs muted">Participant ID <code>{u.participantCode ?? '—'}</code></p>
        {c ? (
          <div className="row mt3" style={{ gap: 20, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            {c.thumbKey
              ? <a href={`/api/certificates/${c.id}?v=view`} target="_blank" rel="noreferrer" aria-label="Open the certificate in a new tab">
                  <img src={`/api/certificates/${c.id}?v=thumb&t=${c.uploadedAt.getTime()}`} alt={`Preview of your certificate for ${e.name}`} width={320} style={{ border: '1px solid var(--line, #e5e7eb)', borderRadius: 6, display: 'block', maxWidth: '100%', height: 'auto' }} /></a>
              : <div style={{ width: 320, maxWidth: '100%', height: 220, border: '1px solid var(--line, #e5e7eb)', borderRadius: 6, display: 'grid', placeItems: 'center' }} className="muted">{typeName(c.fileKey)} file, no preview</div>}
            <div>
              <p className="xs">Uploaded {fmt(c.uploadedAt)}</p>
              <p className="xs muted">{fileName} · {kb(c.size)}</p>
              <div className="acts mt3">
                <a className="btn p" href={`/api/certificates/${c.id}?v=download`}>Download</a>
                <a className="btn o" href={`/api/certificates/${c.id}?v=view`} target="_blank" rel="noreferrer">Open in a new tab</a>
              </div>
            </div>
          </div>
        ) : <p className="xs mt2">Your certificate has not been uploaded yet. You will get an email when it is, and it will appear here.</p>}
      </section>
    </>
  );
}
