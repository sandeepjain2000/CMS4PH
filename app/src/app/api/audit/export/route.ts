/* The audit trail as a CSV, for the filters on the screen (same query parameters). Needs the audit.view permission. */
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { AUDIT_EXPORT_MAX, queryAudit, type AuditFilter } from '@/lib/audit';
import { fmtSec } from '@/lib/format';
import { csvResponse, toCsv } from '@/lib/csv';
import { recordAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const u = await currentUser();
  if (!u) return new Response('Sign in first.', { status: 401 });
  if (!can(u, 'audit.view')) return new Response('Not allowed.', { status: 403 });
  const sp = new URL(req.url).searchParams;
  const f: AuditFilter = { from: sp.get('from') ?? undefined, to: sp.get('to') ?? undefined, actor: sp.get('actor') ?? undefined, action: sp.get('action') ?? undefined,
    event: sp.get('event') ?? undefined, q: sp.get('q') ?? undefined, sort: sp.get('sort') ?? undefined, dir: sp.get('dir') ?? undefined };
  const { rows, total } = await queryAudit(f, { all: true });
  await recordAudit({ actorId: u.id, action: 'Exported the audit trail', object: `${rows.length} entries`, note: [f.from && `from ${f.from}`, f.to && `to ${f.to}`, f.q && `search "${f.q}"`].filter(Boolean).join(', ') });
  const head = ['When (IST)', 'Who', 'Role', 'Action', 'Object', 'Event', 'Details'];
  const body = rows.map(r => [fmtSec(r.at), r.who ?? 'System (automatic)', r.whoRole ?? '', r.action, r.object, r.eventName ?? '', r.note ?? '']);
  const note = total > AUDIT_EXPORT_MAX ? [[`Only the first ${AUDIT_EXPORT_MAX} of ${total} entries are included. Narrow the dates and export again.`]] : [];
  return csvResponse(`audit-trail-${new Date().toISOString().slice(0, 10)}.csv`, toCsv([head, ...body, ...note]));
}
