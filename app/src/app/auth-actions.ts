'use server';
import { redirect } from 'next/navigation';
import { and, eq, gt, or, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser, endSession, startSession } from '@/lib/session';
import { recordAudit } from '@/lib/audit';
import { dummyHash, verifyPassword } from '@/lib/password';

export type LoginState = { error?: string; fieldErrors?: Record<string, string>; username?: string };

// Sign in with a username (or account email) and password
export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const raw = String(form.get('username') ?? '').trim(), password = String(form.get('password') ?? '');
  const fieldErrors: Record<string, string> = {};
  if (!raw) fieldErrors.username = 'Enter your username.';
  if (!password) fieldErrors.password = 'Enter your password.';
  if (Object.keys(fieldErrors).length) return { fieldErrors, username: raw };

  let key = raw.toLowerCase();
  if (key === 'organiser') key = 'organizer'; // both spellings work
  const [u] = await db().select().from(s.users)
    .where(or(eq(sql`lower(${s.users.username})`, key), eq(sql`lower(${s.users.email})`, key))).limit(1);
  // Always check a hash, so an unknown username takes as long as a wrong password
  const good = await verifyPassword(password, u?.passwordHash ?? (await dummyHash()));
  if (!u || !u.passwordHash || !good) {
    // Recorded for real accounts only, so a stranger typing random names cannot fill the trail. At most 20 an hour per account.
    if (u) await recordFailedSignIn(u.id, u.name, 'Wrong password');
    return { error: 'The username or password is not correct.', username: raw };
  }
  if (u.status === 'disabled') {
    await recordFailedSignIn(u.id, u.name, 'Account is disabled');
    return { error: 'This account is disabled. Ask the organiser to enable it.', username: raw };
  }

  await db().update(s.users).set({ lastSignInAt: new Date() }).where(eq(s.users.id, u.id));
  await startSession(u.id, u.sessionVersion);
  await recordAudit({ actorId: u.id, action: 'Signed in', object: u.name, note: u.role });
  redirect('/');
}

async function recordFailedSignIn(userId: string, name: string, why: string) {
  try {   // writing the trail must never stop the sign-in page from answering
    const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(s.auditLog)
      .where(and(eq(s.auditLog.actorId, userId), eq(s.auditLog.action, 'Sign-in failed'), gt(s.auditLog.at, new Date(Date.now() - 3600_000))));
    if (n < 20) await recordAudit({ actorId: userId, action: 'Sign-in failed', object: name, note: why });
  } catch (e) { console.warn('[audit] failed sign-in not recorded:', e); }
}

export async function signOut() {
  const u = await currentUser();
  if (u) await recordAudit({ actorId: u.id, action: 'Signed out', object: u.name });
  await endSession();
  redirect('/login');
}
