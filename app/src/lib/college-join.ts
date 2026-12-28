/* Student registration links. Every college has one secret link, /join/<code>. The student who opens it registers with the
   college filled in from the link. The link can be switched off, expires, and can be replaced by a new one (the old one then stops working). */
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import type { College } from '@/db/schema';
import { appUrl } from '@/lib/mail';

export const JOIN_DAYS = 30;
export const newJoinCode = () => randomBytes(24).toString('base64url');
export const newJoinExpiry = () => new Date(Date.now() + JOIN_DAYS * 24 * 3600_000);
export const joinPath = (code: string) => `/join/${code}`;
export const joinUrl = (code: string) => appUrl() + joinPath(code);

export type JoinState = 'ok' | 'off' | 'expired';
export const joinState = (c: Pick<College, 'joinEnabled' | 'joinExpiresAt' | 'disabledAt'>): JoinState =>
  c.disabledAt || !c.joinEnabled ? 'off' : c.joinExpiresAt && c.joinExpiresAt <= new Date() ? 'expired' : 'ok';

export async function collegeByCode(code: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(code)) return null;
  const [c] = await db().select().from(s.colleges).where(eq(s.colleges.joinCode, code)).limit(1);
  return c ?? null;
}
