/* The audit trail: write an entry, and query the trail with filters, sorting and paging.
   Entries are only ever added by the app. There is no screen that edits or deletes one. */
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gte, ilike, isNull, lt, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { isDate } from '@/lib/events';
import { getProxy } from '@/lib/session';

/* When someone is signed in on a faculty member's behalf, entries say so, so the trail shows who was really behind the action */
async function viaProxy(): Promise<string> {
  try { const p = await getProxy(); return p ? `(on behalf, by ${p.organiser.name})` : ''; } catch { return ''; }   // outside a request (scripts, cron) there is no session
}

/** Add one entry. Never throws: a problem writing the trail must not stop the action that was being recorded. */
export async function recordAudit(o: { actorId?: string | null; action: string; object: string; note?: string; eventId?: string | null }) {
  try {
    const via = await viaProxy(), note = ((o.note ?? '').slice(0, 440) + (via ? ' ' + via : '')).trim();
    await db().insert(s.auditLog).values({ id: `a-${randomUUID()}`, actorId: o.actorId ?? null, action: o.action.slice(0, 120), object: (o.object || '-').slice(0, 300), note: note.slice(0, 500), eventId: o.eventId ?? null });
  } catch (e) { console.warn('[audit] could not write an entry:', e); }
}

export type AuditFilter = { from?: string; to?: string; actor?: string; action?: string; event?: string; q?: string; sort?: string; dir?: string; page?: number };
export const AUDIT_PAGE = 50;
export const AUDIT_EXPORT_MAX = 20000;

const ci = (col: AnyColumn) => sql`lower(${col})`;   // names sort without regard to capital letters
const SORTS: Record<string, AnyColumn | SQL> = {
  when: s.auditLog.at, who: ci(s.users.name), action: ci(s.auditLog.action), object: ci(s.auditLog.object), event: ci(s.events.name),
};
const like = (q: string) => `%${q.replace(/[\\%_]/g, m => '\\' + m)}%`;

function where(f: AuditFilter) {
  const c: (SQL | undefined)[] = [];
  // Dates are IST calendar days
  if (f.from && isDate(f.from)) c.push(gte(s.auditLog.at, new Date(f.from + 'T00:00:00+05:30')));
  if (f.to && isDate(f.to)) c.push(lt(s.auditLog.at, new Date(new Date(f.to + 'T00:00:00+05:30').getTime() + 86400_000)));
  if (f.actor === 'system') c.push(isNull(s.auditLog.actorId)); else if (f.actor) c.push(eq(s.auditLog.actorId, f.actor));
  if (f.action) c.push(eq(s.auditLog.action, f.action));
  if (f.event) c.push(eq(s.auditLog.eventId, f.event));
  const q = f.q?.trim().slice(0, 100);
  if (q) { const p = like(q); c.push(or(ilike(s.auditLog.object, p), ilike(s.auditLog.note, p), ilike(s.auditLog.action, p), ilike(s.users.name, p), ilike(s.events.name, p))); }
  return and(...c);
}

export async function queryAudit(f: AuditFilter, o: { all?: boolean } = {}) {
  const w = where(f);
  const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(s.auditLog)
    .leftJoin(s.users, eq(s.users.id, s.auditLog.actorId)).leftJoin(s.events, eq(s.events.id, s.auditLog.eventId)).where(w);
  const size = o.all ? AUDIT_EXPORT_MAX : AUDIT_PAGE, pages = Math.max(1, Math.ceil(n / size));
  const page = o.all ? 1 : Math.min(Math.max(1, Math.floor(f.page || 1)), pages);
  const dir = f.dir === 'asc' ? asc : desc, col = SORTS[f.sort ?? ''] ?? s.auditLog.at;
  const rows = await db().select({
    id: s.auditLog.id, at: s.auditLog.at, action: s.auditLog.action, object: s.auditLog.object, note: s.auditLog.note,
    eventId: s.auditLog.eventId, eventName: s.events.name, actorId: s.auditLog.actorId, who: s.users.name, whoRole: s.users.role,
  }).from(s.auditLog).leftJoin(s.users, eq(s.users.id, s.auditLog.actorId)).leftJoin(s.events, eq(s.events.id, s.auditLog.eventId))
    .where(w).orderBy(dir(col), desc(s.auditLog.at), asc(s.auditLog.id)).limit(size).offset((page - 1) * size);
  return { rows, total: n, page, pages, size };
}

/** What the filter dropdowns offer: only people, actions and events that appear in the trail */
export async function auditFacets() {
  const [actors, actions, events, sys] = await Promise.all([
    db().selectDistinct({ id: s.users.id, name: s.users.name }).from(s.auditLog).innerJoin(s.users, eq(s.users.id, s.auditLog.actorId)).orderBy(asc(s.users.name)),
    db().selectDistinct({ action: s.auditLog.action }).from(s.auditLog).orderBy(asc(s.auditLog.action)),
    db().selectDistinct({ id: s.events.id, name: s.events.name }).from(s.auditLog).innerJoin(s.events, eq(s.events.id, s.auditLog.eventId)).orderBy(asc(s.events.name)),
    db().select({ id: s.auditLog.id }).from(s.auditLog).where(isNull(s.auditLog.actorId)).limit(1),
  ]);
  return { actors, actions: actions.map(a => a.action), events, hasSystem: sys.length > 0 };
}
