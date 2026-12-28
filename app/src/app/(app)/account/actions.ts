'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { notifyPasswordChanged } from '@/lib/notify';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser, getProxy, startSession } from '@/lib/session';

const NOT_ON_BEHALF = 'You are signed in on this person\'s behalf, so the password and name cannot be changed here. Return to your own account first.';
import { hashPassword, passwordProblem, verifyPassword } from '@/lib/password';

export type PasswordState = { error?: string; fieldErrors?: Record<string, string>; ok?: string };

// Any signed-in user changes their own password. Other devices are signed out; this one stays in.
export async function changePassword(_: PasswordState, f: FormData): Promise<PasswordState> {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (await getProxy()) return { error: NOT_ON_BEHALF };
  const current = String(f.get('current') ?? ''), next = String(f.get('next') ?? ''), again = String(f.get('again') ?? '');
  const fe: Record<string, string> = {};
  if (!current) fe.current = 'Enter your current password.';
  const p = passwordProblem(next);
  if (p) fe.next = p;
  else if (next === current) fe.next = 'Choose a password different from the current one.';
  if (!fe.next && next !== again) fe.again = 'The two new passwords do not match.';
  if (Object.keys(fe).length) return { fieldErrors: fe };
  if (!(await verifyPassword(current, u.passwordHash))) return { fieldErrors: { current: 'Your current password is not correct.' } };

  await db().batch([
    db().update(s.users).set({ passwordHash: await hashPassword(next), passwordChangedAt: new Date(), sessionVersion: u.sessionVersion + 1 }).where(eq(s.users.id, u.id)),
    db().insert(s.auditLog).values({ id: `a-${randomUUID()}`, actorId: u.id, action: 'Changed own password', object: u.name, note: '' }),
  ]);
  await startSession(u.id, u.sessionVersion + 1);
  after(() => notifyPasswordChanged(u.id, null));
  return { ok: 'Password changed. You are still signed in here and signed out on other devices.' };
}

export type ProfileState = { error?: string; fieldErrors?: Record<string, string>; ok?: string };

// Anyone can correct their own display name. Email, role and college are changed by the organiser.
export async function updateProfile(_: ProfileState, f: FormData): Promise<ProfileState> {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (await getProxy()) return { error: NOT_ON_BEHALF };
  const name = String(f.get('name') ?? '').replace(/\s+/g, ' ').trim();
  if (name.length < 2) return { fieldErrors: { name: 'Enter your name, at least 2 characters.' } };
  if (name.length > 120) return { fieldErrors: { name: 'Use 120 characters or fewer.' } };
  if (name === u.name) return { ok: 'Nothing changed.' };
  await db().batch([
    db().update(s.users).set({ name }).where(eq(s.users.id, u.id)),
    db().insert(s.auditLog).values({ id: `a-${randomUUID()}`, actorId: u.id, action: 'Changed own name', object: name, note: `Was ${u.name}` }),
  ]);
  revalidatePath('/', 'layout');
  return { ok: 'Your name is saved. Certificates uploaded before this change keep the old file name.' };
}
