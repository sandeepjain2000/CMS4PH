import type { Role } from '@/db/schema';

const F1 = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// Dates are shown in IST, as in the wireframe
export const fmt = (d: Date | null | undefined) => (d ? F1.format(d) : 'Not set');

export const ROLE_TITLE: Record<Role, string> = {
  organiser: 'Event organiser', participant: 'Participant', judge: 'Judge', faculty: 'Faculty', sponsor: 'Sponsor', admin: 'Platform admin',
};

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// With seconds, for the audit trail
const F3 = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
export const fmtSec = (d: Date | null | undefined) => (d ? F3.format(d) : '');

// Calendar dates stored as YYYY-MM-DD
const F2 = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDate = (d: string | null | undefined) => (d ? F2.format(new Date(d + 'T00:00:00Z')) : 'Not set');
export const dateRange = (a: string | null | undefined, b: string | null | undefined) => (a || b ? `${fmtDate(a)} to ${fmtDate(b)}` : 'Dates not set');

export const roleLabel = (r: Role) => (r === 'participant' ? 'Student' : r === 'admin' ? 'Super admin' : ROLE_TITLE[r]);

export const initials = (name: string) => name.replace(/^(Dr|Prof)\.\s*/, '').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
