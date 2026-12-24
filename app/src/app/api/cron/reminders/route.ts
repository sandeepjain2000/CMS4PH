/* Daily (vercel.json): email judges and teams about sessions in the next 36 hours (each slot once), then copy up to
   three finished Teams recordings into S3.
   Vercel sends "Authorization: Bearer $CRON_SECRET" when CRON_SECRET is set; anything else is refused. */
import { NextResponse } from 'next/server';
import { sendSessionReminders } from '@/lib/notify';
import { fetchDueRecordings } from '@/lib/recordings';
import { ensureDueMeetings } from '@/lib/session-meetings';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;   // copying a recording to S3 can take a few minutes

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const meetings = await ensureDueMeetings();   // first: a session starting today should have its link before the reminders go out
    const reminders = await sendSessionReminders();
    const recordings = await fetchDueRecordings();
    return NextResponse.json({ ok: true, meetings, reminders, recordings });
  } catch (e) {
    console.error('[cron] reminders failed:', e);
    return NextResponse.json({ ok: false, error: 'Reminder run failed' }, { status: 500 });
  }
}
