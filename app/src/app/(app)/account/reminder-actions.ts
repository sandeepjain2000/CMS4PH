'use server';
/* Session reminder times. Only the organiser (events.manage) can change them. */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { recordAudit } from '@/lib/audit';
import { setSetting } from '@/lib/settings';
import { labelOffset, MAX_REMINDERS, offsetsFromRows } from '@/lib/reminders';

export type ReminderState = { error?: string; ok?: string; values?: Record<string, string> };

export async function saveReminders(_: ReminderState, f: FormData): Promise<ReminderState> {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'events.manage')) return { error: 'Only the organiser can change the reminders.' };
  const rows = Array.from({ length: MAX_REMINDERS }, (_, i) => ({ value: String(f.get(`v${i}`) ?? ''), unit: String(f.get(`u${i}`) ?? 'minutes') }));
  const r = offsetsFromRows(rows);
  if ('error' in r) return { error: r.error, values: Object.fromEntries(rows.flatMap((x, i) => [[`v${i}`, x.value], [`u${i}`, x.unit]])) };
  await setSetting('reminder_offsets', r.offsets.join(','), u.id);
  const text = r.offsets.length ? r.offsets.map(labelOffset).join(', ') + ' before' : 'Reminders switched off';
  await recordAudit({ actorId: u.id, action: 'Changed session reminders', object: 'Reminder times', note: text });
  revalidatePath('/account/reminders');
  return { ok: r.offsets.length ? `Saved. Judges and teams are reminded ${text} each session.` : 'Saved. No reminders will be sent.' };
}
