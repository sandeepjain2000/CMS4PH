/* The scheduled job. Two callers:
     - Vercel, once a day (vercel.json; the Hobby plan allows nothing more often). It creates missing Teams links, copies finished
       recordings into S3, and sends the older "next 36 hours" reminder, but only while no 5-minute timer is running.
     - A 5-minute timer (GitHub Actions, .github/workflows/reminders.yml) calling this address with ?precise=1. That sends the
       reminders at the times the organiser set (see sendSessionReminders). Once an hour (the run in the first 10 minutes of the
       hour) it also does the link and recording work.
   Both send "Authorization: Bearer $CRON_SECRET"; anything else is refused. */
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { sendDailyReminders, sendSessionReminders } from '@/lib/notify';
import { fetchDueRecordings } from '@/lib/recordings';
import { ensureDueMeetings } from '@/lib/session-meetings';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;   // copying a recording to S3 can take a few minutes

const TIMER_KEY = 'precise_timer_at';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const url = new URL(req.url), precise = url.searchParams.get('precise') === '1';
    const now = new Date();
    if (precise) {
      // Remember that the timer is alive; the daily run and the Reminders page look at this
      await db().insert(s.settings).values({ key: TIMER_KEY, value: now.toISOString(), updatedAt: now })
        .onConflictDoUpdate({ target: s.settings.key, set: { value: now.toISOString(), updatedAt: now } });
    }
    const hourly = !precise || now.getUTCMinutes() < 10 || url.searchParams.get('all') === '1';
    const meetings = hourly ? await ensureDueMeetings() : 'skipped (hourly)';   // a session should have its link before its reminders go out
    let reminders: unknown;
    if (precise) reminders = await sendSessionReminders();
    else {
      const [t] = await db().select({ v: s.settings.value }).from(s.settings).where(eq(s.settings.key, TIMER_KEY)).limit(1);
      reminders = t && now.getTime() - new Date(t.v).getTime() < 30 * 60_000 ? 'skipped (the 5-minute timer is running)' : await sendDailyReminders();
    }
    const recordings = hourly ? await fetchDueRecordings() : 'skipped (hourly)';
    return NextResponse.json({ ok: true, precise, meetings, reminders, recordings });
  } catch (e) {
    console.error('[cron] reminders failed:', e);
    return NextResponse.json({ ok: false, error: 'Reminder run failed' }, { status: 500 });
  }
}
