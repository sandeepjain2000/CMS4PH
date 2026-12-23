/* One certificate, for the participant it belongs to and for the organiser.
     ?v=thumb      the thumbnail image (small, sent through the function)
     ?v=download   the file, as a download named First_Last.pdf
     ?v=view       the file, shown in the browser
   The full file goes straight from S3 through a 10-minute link, because a function can return at most 4.5 MB. */
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { canManageEvents } from '@/lib/events';
import { downloadName } from '@/lib/certificate-names';
import { hasNamesake } from '@/lib/certificates';
import { describeStorageError, getCmsObject, presignCmsGet } from '@/lib/s3';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const { id } = await params;
  const [c] = await db().select().from(s.certificates).where(eq(s.certificates.id, id)).limit(1);
  // Someone else's certificate looks the same as one that does not exist
  if (!c || (c.userId !== u.id && !canManageEvents(u))) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const v = new URL(req.url).searchParams.get('v') ?? 'view';
  try {
    if (v === 'thumb') {
      if (!c.thumbKey) return NextResponse.json({ error: 'No preview.' }, { status: 404 });
      const obj = await getCmsObject(c.thumbKey);
      const bytes = await obj.Body?.transformToByteArray();
      if (!bytes) return NextResponse.json({ error: 'No preview.' }, { status: 404 });
      return new NextResponse(Buffer.from(bytes), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });
    }
    const [owner] = await db().select({ id: s.users.id, name: s.users.name, code: s.users.participantCode, college: s.users.college }).from(s.users).where(eq(s.users.id, c.userId)).limit(1);
    const ext = c.fileKey.split('.').pop() ?? 'pdf';
    const name = owner ? downloadName(owner.name, owner.code, await hasNamesake(c.eventId, owner), ext) : `certificate.${ext}`;
    const url = await presignCmsGet(c.fileKey, name, 600, v === 'download' ? 'attachment' : 'inline');
    return NextResponse.redirect(url, { status: 302, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ error: describeStorageError(e) }, { status: 404 });
  }
}
