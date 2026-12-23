/* Upload one certificate. The browser sends one file per request (a zip is opened in the browser first),
   because a Vercel function accepts at most 4.5 MB per request.
   Form fields: eventId, file, thumb (optional JPEG preview), and either userId (upload from a participant's row)
   or college (the participant is found from the file name). Organiser only. */
import { NextResponse, after } from 'next/server';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor } from '@/lib/events';
import { CERT_MAX_BYTES, matchFile, parseFileName, sniff, THUMB_MAX_BYTES } from '@/lib/certificate-names';
import { candidatesOf, poolUsers, storeCertificate } from '@/lib/certificates';
import { isS3Configured } from '@/lib/s3';
import { notifyCertificate } from '@/lib/notify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const fail = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return fail('Sign in first.', 401);
  if (!canManageEvents(u)) return fail('Only the organiser uploads certificates.', 403);
  if (!isS3Configured()) return fail('File storage is not configured on the server.', 503);

  const f = await req.formData().catch(() => null);
  if (!f) return fail('The upload could not be read. A single file can be at most 4 MB.');
  const eventId = String(f.get('eventId') ?? ''), college = String(f.get('college') ?? ''), userId = String(f.get('userId') ?? '');
  const file = f.get('file'), thumbPart = f.get('thumb');
  const found = await getEventFor(u, eventId);
  if (!found) return fail('Event not found.', 404);
  if (found.event.status === 'draft') return fail('Publish the event before uploading certificates.');
  if (!(file instanceof File) || !file.name) return fail('No file was sent.');
  if (file.size < 1) return fail('The file is empty.');
  if (file.size > CERT_MAX_BYTES) return fail(`The file is ${(file.size / 1e6).toFixed(1)} MB. A certificate can be at most 4 MB.`);

  // The file name decides the type (and, for a bulk upload, the person); the first bytes must agree with it
  const parsed = parseFileName(file.name);
  const extOk = /\.(pdf|png|jpe?g)$/i.test(file.name);
  if (!extOk) return fail(parsed.ok ? 'Use PDF, PNG or JPG.' : parsed.reason);
  const bytes = Buffer.from(await file.arrayBuffer());
  const kind = sniff(bytes), ext = file.name.split('.').pop()!.toLowerCase() as 'pdf' | 'png' | 'jpg' | 'jpeg';
  if (!kind || kind !== (ext === 'jpeg' ? 'jpg' : ext)) return fail(`This does not look like a real ${ext.toUpperCase()} file.`);

  // Which participant?
  let target: { id: string; name: string; code: string };
  if (userId) {
    const rows = await poolUsersFor(eventId, userId);
    if (!rows) return fail('That person is not a participant of this event.');
    target = rows;
  } else {
    const pool = candidatesOf(await poolUsers(eventId, college));
    const m = matchFile(file.name, pool);
    if (!m.ok) return fail(m.reason, 422);
    target = { id: m.userId, name: m.name, code: m.code };
  }

  let thumb: Buffer | null = null;
  if (thumbPart instanceof File && thumbPart.size > 0 && thumbPart.size <= THUMB_MAX_BYTES) {
    const tb = Buffer.from(await thumbPart.arrayBuffer());
    if (sniff(tb) === 'jpg') thumb = tb;
  }

  try {
    const r = await storeCertificate({ eventId, userId: target.id, bytes, ext, fileName: file.name, thumb, uploadedBy: u.id });
    if (r.status !== 'unchanged') {
      after(() => notifyCertificate(eventId, target.id, r.status === 'replaced'));
      await db().insert(s.auditLog).values({ id: `a-${randomUUID()}`, actorId: u.id, action: r.status === 'replaced' ? 'Replaced certificate' : 'Uploaded certificate', object: `${target.name} (${target.code})`, note: file.name, eventId });
    }
    return NextResponse.json({ ok: true, status: r.status, id: r.id, userId: target.id, name: target.name, code: target.code, thumb: !!thumb });
  } catch (e) {
    console.error('[certificates] upload failed:', e);
    return fail('The certificate could not be saved. Try again.', 500);
  }
}

// A participant of this event, by id (used when uploading from a participant's row)
async function poolUsersFor(eventId: string, userId: string) {
  const [row] = await db().select({ id: s.users.id, name: s.users.name, code: s.users.participantCode }).from(s.eventMembers)
    .innerJoin(s.users, eq(s.users.id, s.eventMembers.userId))
    .where(and(eq(s.eventMembers.eventId, eventId), eq(s.eventMembers.userId, userId), eq(s.eventMembers.role, 'participant'))).limit(1);
  return row && row.code ? { id: row.id, name: row.name, code: row.code } : null;
}
