'use server';
/* Users, passwords and system settings. Allowed for roles with 'users.manage' / 'system.settings'
   (today: super admin and organiser, see src/lib/permissions.ts). */
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { notifyPasswordChanged, sendTestEmail as sendTest } from '@/lib/notify';
import { isMailConfigured } from '@/lib/mail';
import { eq, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser, startSession } from '@/lib/session';
import { can, type Permission } from '@/lib/permissions';
import { generatePassword, hashPassword, passwordProblem } from '@/lib/password';
import { DEMO_ACCOUNTS } from '@/lib/demo-accounts';
import { setSetting } from '@/lib/settings';

export type AdminState = { error?: string; fieldErrors?: Record<string, string>; ok?: string; password?: string };

async function requirePermission(p: Permission) {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, p)) throw new Error('You do not have permission to do this.');
  return u;
}
const audit = (actorId: string, action: string, object: string, note = '') =>
  db().insert(s.auditLog).values({ id: `a-${randomUUID()}`, actorId, action, object, note });
const bump = sql`${s.users.sessionVersion} + 1`;

async function target(id: string) {
  const [t] = await db().select({ id: s.users.id, name: s.users.name, status: s.users.status }).from(s.users).where(eq(s.users.id, id)).limit(1);
  return t ?? null;
}

// Set a new password for someone else. Empty field = generate one. Signs them out everywhere.
export async function resetPassword(_: AdminState, f: FormData): Promise<AdminState> {
  const me = await requirePermission('users.manage');
  const id = String(f.get('userId') ?? ''), typed = String(f.get('password') ?? '').trim();
  if (id === me.id) return { error: 'Use Change password for your own account.' };
  const t = await target(id);
  if (!t) return { error: 'This account no longer exists.' };
  if (typed) { const p = passwordProblem(typed); if (p) return { fieldErrors: { password: p } }; }
  const pw = typed || generatePassword();
  await db().batch([
    db().update(s.users).set({ passwordHash: await hashPassword(pw), passwordChangedAt: new Date(), sessionVersion: bump }).where(eq(s.users.id, id)),
    audit(me.id, 'Reset password', t.name, typed ? 'Password typed by admin' : 'Password generated'),
  ]);
  after(() => notifyPasswordChanged(id, me.id));
  revalidatePath('/admin/users');
  return { ok: `New password for ${t.name}. They are signed out on every device and must use this password next time.`, password: pw };
}

// Disable or enable an account. Disabling signs the person out at once.
export async function setAccountStatus(f: FormData) {
  const me = await requirePermission('users.manage');
  const id = String(f.get('userId') ?? ''), status = String(f.get('status') ?? '') === 'disabled' ? 'disabled' : 'active';
  if (id === me.id) return;
  const t = await target(id);
  if (!t || t.status === status) return;
  await db().batch([
    db().update(s.users).set(status === 'disabled' ? { status, sessionVersion: bump } : { status }).where(eq(s.users.id, id)),
    audit(me.id, status === 'disabled' ? 'Disabled account' : 'Enabled account', t.name),
  ]);
  revalidatePath('/admin/users');
}

export async function setShowDemoCredentials(f: FormData) {
  const me = await requirePermission('system.settings');
  const on = String(f.get('value')) === 'true';
  await audit(me.id, 'Changed system setting', 'Demo accounts on the sign-in page', on ? 'Shown' : 'Hidden');
  await setSetting('show_demo_credentials', on ? 'true' : 'false', me.id);
  revalidatePath('/admin/settings');
  revalidatePath('/login');
}

// Send a test email to yourself, to check the ZeptoMail settings
export async function sendTestEmail(_: AdminState, _f: FormData): Promise<AdminState> {
  const me = await requirePermission('system.settings');
  if (!isMailConfigured()) return { error: 'ZeptoMail is not set up: add ZEPTOMAIL_API_KEY and ZEPTOMAIL_FROM_EMAIL to the environment, then redeploy.' };
  const r = await sendTest(me.id);
  revalidatePath('/admin/settings');
  return r.ok ? { ok: `Test email sent to ${r.to.join(', ')}${r.copiedTo ? ` (QA copy to ${r.copiedTo})` : ''}. Check the inbox, and the spam folder.` } : { error: `Not sent. ${r.error}` };
}

// Put every demo account back to its listed password (username + 123) and enable it again
export async function restoreDemoPasswords(_: AdminState, f: FormData): Promise<AdminState> {
  const me = await requirePermission('system.settings');
  if (String(f.get('confirm') ?? '') !== 'yes') return { fieldErrors: { confirm: 'Tick the box to confirm.' } };
  const hashes = await Promise.all(DEMO_ACCOUNTS.map(a => hashPassword(a.password)));
  const now = new Date();
  await db().batch([
    audit(me.id, 'Restored demo passwords', `${DEMO_ACCOUNTS.length} demo accounts`, 'Everyone signed out'),
    ...DEMO_ACCOUNTS.map((a, i) => db().update(s.users).set({ passwordHash: hashes[i], status: 'active', passwordChangedAt: now, sessionVersion: bump }).where(eq(s.users.id, a.id))),
  ]);
  // Keep the person who did it signed in
  if (DEMO_ACCOUNTS.some(a => a.id === me.id)) await startSession(me.id, me.sessionVersion + 1);
  revalidatePath('/admin', 'layout');
  return { ok: `All ${DEMO_ACCOUNTS.length} demo accounts have their listed passwords again and are enabled. Everyone else was signed out.` };
}
