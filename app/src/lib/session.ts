/* Signed session cookie: "<userId>.<sessionVersion>.<expiresMs>.<hmac>". The HMAC key is SESSION_SECRET,
   so the browser cannot change which user it is signed in as. Raising users.session_version
   (password change, reset, disable) makes every existing cookie for that user invalid. */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import type { User } from '@/db/schema';
import { can } from '@/lib/permissions';

const COOKIE = 'cms_session';
const PROXY_COOKIE = 'cms_proxy';
const PROXY_AGE_S = 2 * 60 * 60;   // a sign-in on someone's behalf lasts 2 hours
const MAX_AGE_S = 60 * 60 * 12; // 12 hours

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET must be set (at least 32 characters)');
  return s;
}
const sign = (payload: string) => createHmac('sha256', secret()).update(payload).digest('base64url');

const cookieOpts = (maxAge: number) => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', maxAge });

export async function startSession(userId: string, version: number, ttlSeconds = MAX_AGE_S) {
  const payload = `${userId}.${version}.${Date.now() + ttlSeconds * 1000}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, cookieOpts(ttlSeconds));
}

// True when the browser still holds a session cookie (so a missing user means it expired or was ended elsewhere)
export async function hadSessionCookie() {
  return !!(await cookies()).get(COOKIE)?.value;
}

export async function endSession() {
  const jar = await cookies();
  jar.delete(COOKIE);
  jar.delete(PROXY_COOKIE);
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

/* ---------- Signing in on someone's behalf (proxy sign-in) ----------
   An organiser or super admin (permission users.proxy) can sign in as an active faculty member, to do the college's work for them.
   The normal session cookie then belongs to the faculty member, so every screen shows what the faculty member sees. A second signed
   cookie remembers who is really behind it. It is tied to that faculty member, expires with the session (2 hours), and stops
   counting if the organiser's own sessions are reset (password change, disable). */
export async function startProxySession(organiser: User, target: User) {
  const exp = Date.now() + PROXY_AGE_S * 1000, payload = `${organiser.id}.${organiser.sessionVersion}.${target.id}.${exp}`;
  (await cookies()).set(PROXY_COOKIE, `${payload}.${sign('proxy|' + payload)}`, cookieOpts(PROXY_AGE_S));
  await startSession(target.id, target.sessionVersion, PROXY_AGE_S);
}

function readProxy(value: string | undefined): { organiserId: string; version: number; targetId: string } | null {
  if (!value) return null;
  const i = value.lastIndexOf('.');
  if (i < 0) return null;
  const payload = value.slice(0, i), given = Buffer.from(value.slice(i + 1)), want = Buffer.from(sign('proxy|' + payload));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  const [organiserId, version, targetId, exp] = payload.split('.');
  if (!organiserId || !targetId || !/^\d+$/.test(version ?? '') || !(Number(exp) > Date.now())) return null;
  return { organiserId, version: Number(version), targetId };
}

/** The real person behind the current session when it is a proxy sign-in, else null */
export async function getProxy(): Promise<{ organiser: User } | null> {
  const jar = await cookies();
  const p = readProxy(jar.get(PROXY_COOKIE)?.value), s = readSession(jar.get(COOKIE)?.value);
  if (!p || !s || s.userId !== p.targetId) return null;
  const [o] = await db().select().from(schema.users).where(eq(schema.users.id, p.organiserId)).limit(1);
  return o && o.status === 'active' && o.sessionVersion === p.version && can(o, 'users.proxy') ? { organiser: o } : null;
}

/** Go back to the organiser's own session. Returns null (and ends the session) if the proxy sign-in is no longer valid. */
export async function endProxySession(): Promise<{ organiser: User; target: User } | null> {
  const proxy = await getProxy(), target = await currentUser();
  (await cookies()).delete(PROXY_COOKIE);
  if (!proxy || !target) { await endSession(); return null; }
  await startSession(proxy.organiser.id, proxy.organiser.sessionVersion);
  return { organiser: proxy.organiser, target };
}