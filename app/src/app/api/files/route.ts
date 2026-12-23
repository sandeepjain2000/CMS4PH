import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { getEventFor } from '@/lib/events';
import { describeStorageError, eventIdFromKey, isCmsKey, presignCmsGet } from '@/lib/s3';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Check access, then send the browser to a 10-minute S3 link. Streaming the bytes through the function would fail
// above Vercel's 4.5 MB response limit (submissions go up to 25 MB, session recordings are larger).
export async function GET(req: Request) {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const key = new URL(req.url).searchParams.get('key') || '';
  if (!isCmsKey(key)) return NextResponse.json({ error: 'Invalid file.' }, { status: 400 });
  const eventId = eventIdFromKey(key);
  if (!eventId || !(await getEventFor(u, eventId))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  // Certificates belong to one participant: they are served only by /api/certificates/<id>, which checks who is asking
  if (key.split('/')[2] === 'certificates') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const url = await presignCmsGet(key, key.split('/').pop() || 'file');
    return NextResponse.redirect(url, { status: 302, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ error: describeStorageError(e) }, { status: 404 });
  }
}
