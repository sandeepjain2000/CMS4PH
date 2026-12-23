'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { matchCertificateFiles, type MatchRow } from '@/app/(app)/events/certificate-actions';
import { expandFiles, uploadCertificate, type PickedFile } from '@/lib/certificate-client';
import { CERT_MAX_BYTES } from '@/lib/certificate-names';

type State = 'ready' | 'refused' | 'uploading' | 'added' | 'replaced' | 'unchanged' | 'failed';
type Item = { file: PickedFile; match: MatchRow; state: State; msg?: string };

const LABEL: Record<State, string> = { ready: 'Ready', refused: 'Not uploaded', uploading: 'Uploading…', added: 'Uploaded', replaced: 'Replaced', unchanged: 'Same file, unchanged', failed: 'Failed' };
const BADGE: Record<State, string> = { ready: 's-pend', refused: 's-warn', uploading: 's-pend', added: 's-ok', replaced: 's-ok', unchanged: 's-pend', failed: 's-red' };

/* Bulk upload for one college: pick a zip (or several files), see which participant each file belongs to, then upload.
   Participants who are not in the upload keep their certificate. A participant who is in it gets the new file. */
export function CertificateBulk({ eventId, college, collegeLabel }: { eventId: string; college: string; collegeLabel: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [phase, setPhase] = useState<'idle' | 'reading' | 'review' | 'uploading' | 'done'>('idle');
  const [error, setError] = useState('');

  const reset = () => { setItems([]); setNotes([]); setPhase('idle'); setError(''); if (input.current) input.current.value = ''; };

  async function pick(list: File[]) {
    if (!list.length) return;
    setError(''); setPhase('reading');
    try {
      const { files, notes: n } = await expandFiles(list);
      setNotes(n);
      if (!files.length) { setPhase('idle'); setError('There are no files to upload.'); return; }
      const matches = await matchCertificateFiles(eventId, college, files.map(f => f.name));
      setItems(files.map((file, i) => {
        const match = matches[i];
        if (!match.ok) return { file, match, state: 'refused' as State, msg: match.reason };
        if (file.blob.size > CERT_MAX_BYTES) return { file, match, state: 'refused' as State, msg: `This file is ${(file.blob.size / 1e6).toFixed(1)} MB. A certificate can be at most 4 MB.` };
        return { file, match, state: 'ready' as State };
      }));
      setPhase('review');
    } catch (e) { setPhase('idle'); setError(e instanceof Error ? `Could not read the upload: ${e.message}` : 'Could not read the upload.'); }
  }

  async function run() {
    setPhase('uploading');
    const todo = items.map((it, i) => ({ it, i })).filter(x => x.it.state === 'ready');
    const set = (i: number, patch: Partial<Item>) => setItems(cur => cur.map((x, j) => (j === i ? { ...x, ...patch } : x)));
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const { it, i } = todo[next++];
        set(i, { state: 'uploading' });
        const r = await uploadCertificate({ eventId, college, file: it.file });
        set(i, r.ok ? { state: r.status } : { state: 'failed', msg: r.error });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setPhase('done');
    router.refresh();   // the list below shows the new certificates and previews
  }

  const count = (s: State) => items.filter(i => i.state === s).length;
  const ready = count('ready'), done = count('added') + count('replaced') + count('unchanged');
  const total = items.filter(i => i.state !== 'refused').length;

  return (
    <section className="card" aria-labelledby="h-bulk">
      <h2 className="h3" id="h-bulk">Upload certificates for {collegeLabel}</h2>
      <p className="xs mt1">Pick one <b>zip</b> with all the certificates, or select several files. Each file is named after the participant:
        <code> First_Last.pdf</code>, or <code>First_Last_PH00042.pdf</code> when two participants share a name. Middle names are left out. PDF, PNG or JPG, 4 MB at most each.
        Uploading a participant again replaces their certificate; participants who are not in the upload keep theirs.</p>

      {phase === 'idle' || phase === 'reading' ? (
        <div className="mt3" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void pick(Array.from(e.dataTransfer.files)); }}>
          <label className="lbl" htmlFor={`cert-pick-${eventId}`}>Zip or certificate files</label>
          <input ref={input} id={`cert-pick-${eventId}`} className="in" type="file" multiple accept=".zip,.pdf,.png,.jpg,.jpeg,application/zip" disabled={phase === 'reading'}
            onChange={e => void pick(Array.from(e.target.files ?? []))} />
          <div className="help">{phase === 'reading' ? 'Reading the files and matching names…' : 'You can also drop the files here.'}</div>
        </div>
      ) : null}
      {error && <div className="alert red xs mt3" role="alert"><span className="ico">!</span><div>{error}</div></div>}

      {items.length > 0 && (
        <div className="mt3">
          {notes.map(n => <p key={n} className="xs muted">{n}</p>)}
          <p className="xs mt1" role="status" aria-live="polite">
            <b>{items.length} file{items.length === 1 ? '' : 's'}:</b>{' '}
            {phase === 'review' && <>{ready} ready, {count('refused')} need attention.</>}
            {phase === 'uploading' && <>{done + count('failed')} of {total} sent.</>}
            {phase === 'done' && <>{count('added')} uploaded, {count('replaced')} replaced, {count('unchanged')} unchanged, {count('failed')} failed, {count('refused')} not uploaded.</>}
          </p>
          <div className="tbl mt2"><div className="tscroll"><table className="t">
            <thead><tr><th scope="col">File</th><th scope="col">Participant</th><th scope="col">Result</th></tr></thead>
            <tbody>{items.map((it, i) => (
              <tr key={i}>
                <td className="xs">{it.file.name}<div className="sub">{(it.file.blob.size / 1024).toFixed(0)} KB</div></td>
                <td className="xs">{it.match.ok ? <><b>{it.match.name}</b><div className="sub">{it.match.code}{it.match.replaces && it.state === 'ready' ? ' · replaces the current certificate' : ''}</div></> : <span className="muted">—</span>}</td>
                <td className="xs"><span className={'badge ' + BADGE[it.state]}>{LABEL[it.state]}</span>{it.msg && <div className="sub" style={{ maxWidth: 360 }}>{it.msg}</div>}</td>
              </tr>))}
            </tbody></table></div></div>
          <div className="row mt3" style={{ gap: 8 }}>
            {phase === 'review' && ready > 0 && <button type="button" className="btn p" onClick={() => void run()}>Upload {ready} certificate{ready === 1 ? '' : 's'}</button>}
            {phase !== 'uploading' && <button type="button" className="btn o" onClick={reset}>{phase === 'done' ? 'Upload more' : 'Cancel'}</button>}
          </div>
          {phase === 'review' && count('refused') > 0 && <p className="xs muted mt2">Files that need attention are skipped. Fix the file names and upload them again; the ones already uploaded stay as they are.</p>}
        </div>
      )}
    </section>
  );
}

/* Upload (or replace) one participant's certificate from their row. The participant is chosen, so the file name does not matter. */
export function CertificateRowUpload({ eventId, userId, name, has }: { eventId: string; userId: string; name: string; has: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function pick(f: File | undefined) {
    if (!f) return;
    setBusy(true); setMsg(null);
    const r = await uploadCertificate({ eventId, userId, file: { name: f.name, blob: f } });
    setBusy(false);
    if (input.current) input.current.value = '';
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: r.status === 'unchanged' ? 'Same file, nothing changed.' : r.status === 'replaced' ? 'Replaced.' : 'Uploaded.' });
    router.refresh();
  }
  return (
    <div>
      <input ref={input} type="file" accept=".pdf,.png,.jpg,.jpeg" className="sr-only" id={`row-${userId}`} aria-label={`Certificate file for ${name}`} disabled={busy} onChange={e => void pick(e.target.files?.[0])} />
      <label htmlFor={`row-${userId}`} className="btn o sm" style={{ cursor: busy ? 'wait' : 'pointer' }}>{busy ? 'Uploading…' : has ? 'Replace' : 'Upload'}<span className="sr-only"> certificate for {name}</span></label>
      {msg && <div className="sub" role={msg.ok ? 'status' : 'alert'} style={{ color: msg.ok ? undefined : 'var(--red, #b91c1c)', maxWidth: 220 }}>{msg.text}</div>}
    </div>
  );
}
