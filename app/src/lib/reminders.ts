/* Session reminder times. The organiser chooses up to 5 times before a session (for example 1 day, 4 hours, 30 minutes).
   They are stored in the system setting "reminder_offsets" as minutes, smallest first, for example "30,240,1440". */
import { getSetting } from '@/lib/settings';

export const MAX_REMINDERS = 5;
export const MIN_MINUTES = 5;
export const MAX_MINUTES = 14 * 1440;   // two weeks
/** A reminder is sent at most this long after its time. After that it is skipped, so a session booked late does not get "1 day before" an hour before. */
export const GRACE_MINUTES = 60;
export const UNIT_MINUTES = { minutes: 1, hours: 60, days: 1440 } as const;
export type Unit = keyof typeof UNIT_MINUTES;

export function parseOffsets(v: string): number[] {
  const n = v.split(',').map(x => Number(x.trim())).filter(x => Number.isInteger(x) && x >= MIN_MINUTES && x <= MAX_MINUTES);
  return [...new Set(n)].sort((a, b) => a - b).slice(0, MAX_REMINDERS);
}
export const getOffsets = async () => parseOffsets(await getSetting('reminder_offsets'));

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** 30 -> "30 minutes", 240 -> "4 hours", 1440 -> "1 day", 90 -> "1 hour 30 minutes" */
export function labelOffset(m: number): string {
  if (m % 1440 === 0) return plural(m / 1440, 'day');
  if (m % 60 === 0) return plural(m / 60, 'hour');
  if (m > 60) return `${plural(Math.floor(m / 60), 'hour')} ${plural(m % 60, 'minute')}`;
  return plural(m, 'minute');
}
/** The largest unit that divides the minutes exactly, for showing a saved value in the form */
export function splitOffset(m: number): { value: number; unit: Unit } {
  if (m % 1440 === 0) return { value: m / 1440, unit: 'days' };
  if (m % 60 === 0) return { value: m / 60, unit: 'hours' };
  return { value: m, unit: 'minutes' };
}

/** Form rows (a number and a unit each) to minutes. Empty rows are ignored. */
export function offsetsFromRows(rows: { value: string; unit: string }[]): { offsets: number[] } | { error: string } {
  const out: number[] = [];
  for (const [i, r] of rows.entries()) {
    const raw = r.value.trim();
    if (!raw) continue;
    const unit = (UNIT_MINUTES as Record<string, number>)[r.unit];
    if (!unit) return { error: `Row ${i + 1}: choose minutes, hours or days.` };
    if (!/^\d{1,5}$/.test(raw) || Number(raw) < 1) return { error: `Row ${i + 1}: enter a whole number of 1 or more.` };
    const m = Number(raw) * unit;
    if (m < MIN_MINUTES) return { error: `Row ${i + 1}: the earliest reminder is ${MIN_MINUTES} minutes before.` };
    if (m > MAX_MINUTES) return { error: `Row ${i + 1}: the latest reminder is 14 days before.` };
    if (out.includes(m)) return { error: `Row ${i + 1}: ${labelOffset(m)} is already in the list.` };
    out.push(m);
  }
  if (out.length > MAX_REMINDERS) return { error: `Use at most ${MAX_REMINDERS} reminders.` };
  return { offsets: out.sort((a, b) => a - b) };
}
