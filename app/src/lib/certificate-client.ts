/* Browser side of certificate uploads: open a zip, make a thumbnail, send one file. Import from client components only.
   A zip is opened in the browser because one request to Vercel may carry at most 4.5 MB, and a zip of many
   certificates is usually bigger. The server still checks every file it receives. */
import { CERT_MAX_BYTES, CERT_MIME } from '@/lib/certificate-names';

export type PickedFile = { name: string; blob: Blob };
export type UploadResult = { ok: true; status: 'added' | 'replaced' | 'unchanged'; name: string; code: string; thumb: boolean } | { ok: false; error: string };

const JUNK = /(^|\/)(__MACOSX\/|\.|thumbs\.db$|desktop\.ini$)/i;
const MAX_FILES = 500;
const typeOf = (name: string) => CERT_MIME[(name.split('.').pop() ?? '').toLowerCase()] ?? 'application/octet-stream';

/** Turn what the organiser picked (a zip, or files) into a flat list of files. Folders inside a zip are ignored. */
export async function expandFiles(list: File[]): Promise<{ files: PickedFile[]; notes: string[] }> {
  const files: PickedFile[] = [], notes: string[] = [];
  for (const f of list) {
    const isZip = /\.zip$/i.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-zip-compressed';
    if (!isZip) { files.push({ name: f.name, blob: f }); continue; }
    const { unzip } = await import('fflate');
    const data = new Uint8Array(await f.arrayBuffer());
    const entries = await new Promise<Record<string, Uint8Array>>((resolve, reject) =>
      unzip(data, { filter: e => !e.name.endsWith('/') && !JUNK.test(e.name) && e.originalSize <= 25_000_000 }, (err, out) => (err ? reject(err) : resolve(out))));
    const names = Object.keys(entries);
    if (!names.length) notes.push(`${f.name}: the zip has no files in it.`);
    for (const path of names) {
      const base = path.split('/').pop()!;
      files.push({ name: base, blob: new Blob([entries[path] as BlobPart], { type: typeOf(base) }) });
    }
    if (names.length) notes.push(`${f.name}: opened ${names.length} file${names.length === 1 ? '' : 's'}.`);
  }
  if (files.length > MAX_FILES) { notes.push(`Only the first ${MAX_FILES} files are used; upload the rest as a second batch.`); files.length = MAX_FILES; }
  return { files, notes };
}

const withTimeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const toJpeg = (canvas: HTMLCanvasElement) => new Promise<Blob | null>(res => canvas.toBlob(b => res(b), 'image/jpeg', 0.82));

/** A 480-pixel-wide JPEG preview of a certificate, or null when it cannot be made (the upload still goes ahead) */
export async function makeThumb(blob: Blob, name: string): Promise<Blob | null> {
  try {
    const ext = (name.split('.').pop() ?? '').toLowerCase();
    const W = 480, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (ext === 'pdf') {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
      const doc = await withTimeout(task.promise, 20_000);
      try {
        const page = await doc.getPage(1), base = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: W / base.width });
        canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        await withTimeout(page.render({ canvas, canvasContext: ctx, viewport }).promise, 20_000);
      } finally { void task.destroy(); }
    } else {
      const bmp = await withTimeout(createImageBitmap(blob), 20_000);
      const scale = Math.min(1, W / bmp.width);
      canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);   // transparent PNGs get a white page
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height); bmp.close();
    }
    return await toJpeg(canvas);
  } catch { return null; }
}

/** Send one certificate. Give userId (upload from a participant's row) or college (the file name picks the person). */
export async function uploadCertificate(o: { eventId: string; college?: string; userId?: string; file: PickedFile }): Promise<UploadResult> {
  if (o.file.blob.size > CERT_MAX_BYTES) return { ok: false, error: `This file is ${(o.file.blob.size / 1e6).toFixed(1)} MB. A certificate can be at most 4 MB.` };
  const fd = new FormData();
  fd.set('eventId', o.eventId);
  if (o.userId) fd.set('userId', o.userId); else fd.set('college', o.college ?? '');
  fd.set('file', new File([o.file.blob], o.file.name, { type: typeOf(o.file.name) }));
  const thumb = await makeThumb(o.file.blob, o.file.name);
  if (thumb) fd.set('thumb', new File([thumb], 'thumb.jpg', { type: 'image/jpeg' }));
  try {
    const res = await fetch('/api/certificates', { method: 'POST', body: fd });
    const j = await res.json().catch(() => null) as { ok?: boolean; status?: 'added' | 'replaced' | 'unchanged'; name?: string; code?: string; thumb?: boolean; error?: string } | null;
    if (res.ok && j?.ok && j.status) return { ok: true, status: j.status, name: j.name ?? '', code: j.code ?? '', thumb: !!j.thumb };
    return { ok: false, error: j?.error ?? (res.status === 413 ? 'The file is too large for one upload (4 MB at most).' : `The server answered ${res.status}.`) };
  } catch { return { ok: false, error: 'The upload did not reach the server. Check the connection and try again.' }; }
}
