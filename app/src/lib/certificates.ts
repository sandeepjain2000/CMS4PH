/* Certificates: who can get one, the roster for an event and college, and storing an upload.
   One certificate per participant per event. Uploading again for the same participant replaces it
   (new file stored, then the old one deleted). Participants who are not in the upload are left alone. */
import { createHash, randomUUID } from 'node:crypto';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { baseName, CERT_MIME, nameParts, norm, type Candidate } from '@/lib/certificate-names';
import { deleteCmsObject, putCmsObject } from '@/lib/s3';

const inCollege = (college: string) => (college ? eq(s.users.college, college) : isNull(s.users.college));

/** Participants of an event who belong to one college ('' means no college on the account) */
export async function poolUsers(eventId: string, college: string) {
  return db().select({ id: s.users.id, name: s.users.name, code: s.users.participantCode, email: s.users.email, status: s.users.status })
    .from(s.eventMembers).innerJoin(s.users, eq(s.users.id, s.eventMembers.userId))
    .where(and(eq(s.eventMembers.eventId, eventId), eq(s.eventMembers.role, 'participant'), inCollege(college)))
    .orderBy(asc(s.users.name));
}

export const candidatesOf = (rows: Awaited<ReturnType<typeof poolUsers>>): Candidate[] =>
  rows.filter(r => r.code).map(r => ({ id: r.id, name: r.name, code: r.code! }));

/** Colleges that have participants in this event, with how many already have a certificate */
export async function collegesOfEvent(eventId: string) {
  return db().select({ college: s.users.college, total: sql<number>`count(*)::int`, withCert: sql<number>`count(${s.certificates.id})::int` })
    .from(s.eventMembers).innerJoin(s.users, eq(s.users.id, s.eventMembers.userId))
    .leftJoin(s.certificates, and(eq(s.certificates.eventId, s.eventMembers.eventId), eq(s.certificates.userId, s.eventMembers.userId)))
    .where(and(eq(s.eventMembers.eventId, eventId), eq(s.eventMembers.role, 'participant')))
    .groupBy(s.users.college).orderBy(asc(s.users.college));
}

const nameKey = (full: string) => { const p = nameParts(full); return p.last ? `${norm(p.first)}|${norm(p.last)}` : ''; };

/** Everyone in the college for this event, with their certificate (if any) and the file name to use */
export async function rosterOf(eventId: string, college: string) {
  const users = await poolUsers(eventId, college);
  const certs = await db().select().from(s.certificates).where(eq(s.certificates.eventId, eventId));
  const byUser = new Map(certs.map(c => [c.userId, c]));
  const count = new Map<string, number>();
  for (const u of users) { const k = nameKey(u.name); if (k) count.set(k, (count.get(k) ?? 0) + 1); }
  return users.map(u => {
    const namesake = !!nameKey(u.name) && (count.get(nameKey(u.name)) ?? 0) > 1;
    return { ...u, cert: byUser.get(u.id) ?? null, namesake, expected: baseName(u.name, u.code, namesake) };
  });
}

/** Does another participant of the same event and college share this person's first and last name? */
export async function hasNamesake(eventId: string, user: { id: string; name: string; college: string | null }) {
  const k = nameKey(user.name);
  if (!k) return false;
  const pool = await poolUsers(eventId, user.college ?? '');
  return pool.filter(p => p.id !== user.id && nameKey(p.name) === k).length > 0;
}

export type StoreResult = { status: 'added' | 'replaced' | 'unchanged'; id: string };

/** Save a certificate (and its thumbnail) for one participant. Replaces the previous one for that participant only. */
export async function storeCertificate(o: { eventId: string; userId: string; bytes: Buffer; ext: 'pdf' | 'png' | 'jpg' | 'jpeg'; fileName: string; thumb?: Buffer | null; uploadedBy: string }): Promise<StoreResult> {
  const sha256 = createHash('sha256').update(o.bytes).digest('hex');
  const [existing] = await db().select().from(s.certificates).where(and(eq(s.certificates.eventId, o.eventId), eq(s.certificates.userId, o.userId))).limit(1);
  // The very same file again changes nothing, so nobody is emailed twice for it
  if (existing && existing.sha256 === sha256) return { status: 'unchanged', id: existing.id };

  const id = existing?.id ?? `ce-${randomUUID()}`;
  const stamp = randomUUID(), dir = `competitions/${o.eventId}/certificates/${o.userId}`;
  const fileKey = `${dir}/${stamp}.${o.ext}`, thumbKey = o.thumb ? `${dir}/${stamp}-thumb.jpg` : null;
  await putCmsObject(fileKey, o.bytes, CERT_MIME[o.ext]);
  if (thumbKey && o.thumb) await putCmsObject(thumbKey, o.thumb, 'image/jpeg');
  const row = { fileKey, thumbKey, fileName: o.fileName.slice(0, 200), contentType: CERT_MIME[o.ext], size: o.bytes.length, sha256, uploadedBy: o.uploadedBy, uploadedAt: new Date() };
  try {
    await db().insert(s.certificates).values({ id, eventId: o.eventId, userId: o.userId, ...row })
      .onConflictDoUpdate({ target: [s.certificates.eventId, s.certificates.userId], set: row });
  } catch (e) {
    // Do not leave the new files behind when the record could not be written
    await deleteCmsObject(fileKey).catch(() => null);
    if (thumbKey) await deleteCmsObject(thumbKey).catch(() => null);
    throw e;
  }
  if (existing) {
    await deleteCmsObject(existing.fileKey).catch(() => null);
    if (existing.thumbKey) await deleteCmsObject(existing.thumbKey).catch(() => null);
  }
  return { status: existing ? 'replaced' : 'added', id };
}
