'use server';
import { redirect } from 'next/navigation';
import { eq, or, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { endSession, startSession } from '@/lib/session';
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
  if (!u || !u.passwordHash || !good) return { error: 'The username or password is not correct.', username: raw };
  if (u.status === 'disabled') return { error: 'This account is disabled. Ask the organiser to enable it.', username: raw };

  await db().update(s.users).set({ lastSignInAt: new Date() }).where(eq(s.users.id, u.id));
  await startSession(u.id, u.sessionVersion);
  redirect('/');
}

export async function signOut() {
  await endSession();
  redirect('/login');
}
