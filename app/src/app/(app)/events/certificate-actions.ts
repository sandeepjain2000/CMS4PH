'use server';
/* Certificates: the dry run for a bulk upload. The files themselves go through /api/certificates. */
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor } from '@/lib/events';
import { matchBatch } from '@/lib/certificate-names';
import { candidatesOf, poolUsers } from '@/lib/certificates';

export type MatchRow = { file: string; ok: true; name: string; code: string; replaces: boolean } | { file: string; ok: false; reason: string };

/** For each file name: which participant of this college it belongs to, and whether it would replace a certificate */
export async function matchCertificateFiles(eventId: string, college: string, files: string[]): Promise<MatchRow[]> {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!canManageEvents(u) || !(await getEventFor(u, eventId))) throw new Error('Only the organiser can upload certificates.');
  const names = files.slice(0, 500).map(f => String(f).slice(0, 300));
  const results = matchBatch(names, candidatesOf(await poolUsers(eventId, String(college ?? ''))));
  const have = new Set((await db().select({ userId: s.certificates.userId }).from(s.certificates).where(eq(s.certificates.eventId, eventId))).map(c => c.userId));
  return results.map(r => (r.ok ? { file: r.file, ok: true as const, name: r.name, code: r.code, replaces: have.has(r.userId) } : { file: r.file, ok: false as const, reason: r.reason }));
}
