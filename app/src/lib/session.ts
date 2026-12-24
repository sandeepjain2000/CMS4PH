/* Signed session cookie: "<userId>.<sessionVersion>.<expiresMs>.<hmac>". The HMAC key is SESSION_SECRET,
   so the browser cannot change which user it is signed in as. Raising users.session_version
   (password change, reset, disable) makes every existing cookie for that user invalid. */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import type { User } from '@/db/schema';

const COOKIE = 'cms_session';
const MAX_AGE_S = 60 * 60 * 12; // 12 hours

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET must be set (at least 32 characters)');
  return s;
}
const sign = (payload: string) => createHmac('sha256', secret()).update(payload).digest('base64url');

export async function startSession(userId: string, version: number) {
  const payload = `${userId}.${version}.${Date.now() + MAX_AGE_S * 1000}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: MAX_AGE_S,
  });
}

// True when the browser still holds a session cookie (so a missing user means it expired or was ended elsewhere)
export async function hadSessionCookie() {
  return !!(await cookies()).get(COOKIE)?.value;
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

function readSession(value: string | undefined): { userId: string; version: number } | null {
  if (!value) return null;
  const i = value.lastIndexOf('.');
  if (i < 0) return null;
  const payload = value.slice(0, i), given = Buffer.from(value.slice(i + 1)), want = Buffer.from(sign(payload));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  const parts = payload.split('.');
  if (parts.length !== 3) return null;
  const [userId, version, exp] = parts;
  if (!userId || !(Number(exp) > Date.now()) || !/^\d+$/.test(version)) return null;
  return { userId, version: Number(version) };
}

// The signed-in user, or null. Disabled accounts and outdated sessions count as signed out.
export async function currentUser(): Promise<User | null> {
  const s = readSession((await cookies()).get(COOKIE)?.value);
  if (!s) return null;
  const [u] = await db().select().from(schema.users).where(eq(schema.users.id, s.userId)).limit(1);
  return u && u.status !== 'disabled' && u.sessionVersion === s.version ? u : null;
}
