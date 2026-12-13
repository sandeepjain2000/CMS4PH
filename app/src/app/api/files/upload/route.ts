import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor } from '@/lib/events';
import { myTeam } from '@/lib/compete';
import { checkFileMeta, describeStorageError, isS3Configured, putCmsBuffer } from '@/lib/s3';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  if (!isS3Configured()) return NextResponse.json({ error: 'File storage is not configured on the server.' }, { status: 503 });
  const form = await req.formData();
  const eventId = String(form.get('eventId') || '');
  const file = form.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'No file selected.' }, { status: 400 });
  const found = await getEventFor(u, eventId);
  if (!found) return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
  const team = await myTeam(eventId, u.id);
  if (!team && !canManageEvents(u)) return NextResponse.json({ error: 'You are not on a team in this event.' }, { status: 403 });
  const bad = checkFileMeta(file.name, file.size);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  try {
    const body = Buffer.from(await file.arrayBuffer());
    const p = await putCmsBuffer(eventId, team?.id || u.id, file.name, body, file.type || 'application/octet-stream');
    return NextResponse.json({ ok: true, key: p.key, name: file.name, size: file.size });
  } catch (e) {
    return NextResponse.json({ error: describeStorageError(e) }, { status: 500 });
  }
}
