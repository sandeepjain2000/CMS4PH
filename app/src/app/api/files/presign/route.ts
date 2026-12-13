import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor } from '@/lib/events';
import { myTeam } from '@/lib/compete';
import { checkFileMeta, isS3Configured, presignCmsPut } from '@/lib/s3';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  if (!isS3Configured()) return NextResponse.json({ error: 'File storage is not configured on the server.' }, { status: 503 });
  const b = await req.json().catch(() => null) as { eventId?: string; fileName?: string; size?: number } | null;
  const eventId = String(b?.eventId || ''), fileName = String(b?.fileName || ''), size = Number(b?.size || 0);
  const found = await getEventFor(u, eventId);
  if (!found) return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
  const team = await myTeam(eventId, u.id);
  if (!team && !canManageEvents(u)) return NextResponse.json({ error: 'You are not on a team in this event.' }, { status: 403 });
  const bad = checkFileMeta(fileName, size);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  try {
    const p = await presignCmsPut(eventId, team?.id || u.id, fileName);
    return NextResponse.json({ ok: true, key: p.key, uploadUrl: p.uploadUrl });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not prepare the upload.' }, { status: 500 });
  }
}
