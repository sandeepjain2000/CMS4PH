import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { getEventFor } from '@/lib/events';
import { describeStorageError, eventIdFromKey, getCmsObject, isCmsKey } from '@/lib/s3';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const key = new URL(req.url).searchParams.get('key') || '';
  if (!isCmsKey(key)) return NextResponse.json({ error: 'Invalid file.' }, { status: 400 });
  const eventId = eventIdFromKey(key);
  if (!eventId || !(await getEventFor(u, eventId))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const object = await getCmsObject(key);
    const bytes = await object.Body?.transformToByteArray();
    if (!bytes) return NextResponse.json({ error: 'Empty file.' }, { status: 404 });
    const name = key.split('/').pop() || 'file';
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        'Content-Type': object.ContentType || 'application/octet-stream',
        'Content-Disposition': `inline; filename="${name.replace(/"/g, '')}"`,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    return NextResponse.json({ error: describeStorageError(e) }, { status: 404 });
  }
}
