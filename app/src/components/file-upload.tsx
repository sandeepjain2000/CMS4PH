'use client';
import { useState } from 'react';
import { MAX_FILES } from '@/lib/s3-limits';

export type UploadedFile = { name: string; key: string; size: number };

async function sendFile(eventId: string, file: File): Promise<UploadedFile> {
  let preError = '';
  try {
    const pre = await fetch('/api/files/presign', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId, fileName: file.name, size: file.size }),
    });
    const pj = await pre.json().catch(() => ({})) as { ok?: boolean; key?: string; uploadUrl?: string; error?: string };
    preError = pj.error || '';
    // Browser PUT to S3 often throws "Failed to fetch" on CORS; catch and fall through to the server upload.
    if (pre.ok && pj.uploadUrl && pj.key) {
      try {
        const put = await fetch(pj.uploadUrl, { method: 'PUT', body: file });
        if (put.ok) return { name: file.name, key: pj.key, size: file.size };
      } catch { /* use server upload below */ }
    }
  } catch { /* use server upload below */ }

  const fd = new FormData();
  fd.set('eventId', eventId);
  fd.set('file', file);
  const res = await fetch('/api/files/upload', { method: 'POST', body: fd });
  const j = await res.json().catch(() => ({})) as { ok?: boolean; key?: string; name?: string; size?: number; error?: string };
  if (!res.ok || !j.key) throw new Error(j.error || preError || 'Upload failed.');
  return { name: j.name || file.name, key: j.key, size: j.size || file.size };
}

export function FileUpload({ eventId, initial, s3ok }: { eventId: string; initial: UploadedFile[]; s3ok: boolean }) {
  const [files, setFiles] = useState<UploadedFile[]>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function onPick(list: FileList | null) {
    if (!list?.length) return;
    setErr(''); setBusy(true);
    try {
      const next = [...files];
      for (const file of Array.from(list)) {
        if (next.length >= MAX_FILES) break;
        next.push(await sendFile(eventId, file));
      }
      setFiles(next);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Upload failed.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="fld">
      <input type="hidden" name="filesJson" value={JSON.stringify(files)} />
      <label className="lbl">Files</label>
      {!s3ok && <p className="help">File storage is not configured on this server yet.</p>}
      {s3ok && (
        <input className="in" type="file" multiple disabled={busy} onChange={e => { void onPick(e.target.files); e.target.value = ''; }}
          accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.png,.jpg,.jpeg,.txt,.csv" />
      )}
      {busy && <p className="help">Uploading…</p>}
      {err && <div className="errt">{err}</div>}
      {files.length > 0 && (
        <ul className="xs mt2" style={{ paddingLeft: 18 }}>
          {files.map((f, i) => (
            <li key={f.key}>{f.name}
              <button type="button" className="ulink xs" style={{ marginLeft: 8 }} onClick={() => setFiles(files.filter((_, j) => j !== i))}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <div className="help">Up to {MAX_FILES} files, 25 MB each. Stored in the PlacementHub S3 bucket under competitions/.</div>
    </div>
  );
}
