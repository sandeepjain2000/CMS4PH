'use server';
/* Users, passwords and system settings. Allowed for roles with 'users.manage' / 'system.settings'
   (today: super admin and organiser, see src/lib/permissions.ts). */
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { notifyInvite, notifyPasswordChanged, sendTestEmail as sendTest } from '@/lib/notify';
import { createInviteTokens, createToken } from '@/lib/auth-tokens';
import { parseCsv } from '@/lib/csv';
import type { Role } from '@/db/schema';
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
    db().update(s.users).set({ passwordHash: await hashPassword(pw), passwordChangedAt: new Date(), sessionVersion: bump, failedSignIns: 0, lockedUntil: null, status: t.status === 'invited' ? 'active' : t.status }).where(eq(s.users.id, id)),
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

/* ---------- Import accounts from a CSV file ----------
   Columns: name, email, role, college (organisation for sponsors). Each new account starts as "invited" with no password
   and gets an email with a link to choose one. Rows that cannot be imported are listed, the rest go through. */
export type ImportState = { error?: string; report?: { created: number; emailed: boolean; skipped: { row: number; who: string; why: string }[] } };
const MAX_IMPORT_ROWS = 300;
const ROLE_WORDS: Record<string, Role> = {
  student: 'participant', participant: 'participant', faculty: 'faculty', teacher: 'faculty', judge: 'judge', sponsor: 'sponsor',
  organiser: 'organiser', organizer: 'organiser', admin: 'admin', 'super admin': 'admin', superadmin: 'admin',
};
const HEADERS: Record<string, string> = {
  name: 'name', 'full name': 'name', email: 'email', 'email address': 'email', 'e-mail': 'email', role: 'role',
  college: 'college', institute: 'college', institution: 'college', organisation: 'college', organization: 'college', org: 'college', company: 'college',
};

export async function importUsers(_: ImportState, f: FormData): Promise<ImportState> {
  const me = await requirePermission('users.manage');
  const file = f.get('file');
  let text = String(f.get('csv') ?? '');
  if (file instanceof File && file.size) {
    if (file.size > 1_000_000) return { error: 'The file is larger than 1 MB. Split it into smaller files.' };
    text = await file.text();
  }
  if (!text.trim()) return { error: 'Choose a CSV file, or paste the rows.' };
  const rows = parseCsv(text);
  const head = rows[0]?.map(h => HEADERS[h.toLowerCase()] ?? '') ?? [];
  if (!head.includes('name') || !head.includes('email') || !head.includes('role')) return { error: 'The first row must name the columns: name, email, role, college.' };
  const body = rows.slice(1);
  if (!body.length) return { error: 'The file has a header row but no people.' };
  if (body.length > MAX_IMPORT_ROWS) return { error: `Import at most ${MAX_IMPORT_ROWS} people at a time. This file has ${body.length}.` };

  const col = (r: string[], k: string) => (head.includes(k) ? r[head.indexOf(k)] ?? '' : '').trim();
  const existing = new Set((await db().select({ e: sql<string>`lower(${s.users.email})` }).from(s.users)).map(x => x.e));
  const skipped: { row: number; who: string; why: string }[] = [];
  const fresh: (typeof s.users.$inferInsert)[] = [];
  body.forEach((r, i) => {
    const row = i + 2, name = col(r, 'name').replace(/\s+/g, ' '), email = col(r, 'email').toLowerCase(), roleWord = col(r, 'role').toLowerCase(), college = col(r, 'college').replace(/\s+/g, ' ');
    const who = name || email || '(empty)', bad = (why: string) => skipped.push({ row, who, why });
    const role = ROLE_WORDS[roleWord];
    if (name.length < 2) return bad('Name is missing.');
    if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) return bad('Email address is not valid.');
    if (!role) return bad(`Role "${col(r, 'role')}" is not one of: student, faculty, judge, sponsor, organiser, admin.`);
    if ((role === 'participant' || role === 'faculty') && !college) return bad('College is required for students and faculty.');
    if (existing.has(email)) return bad('An account with this email already exists.');
    existing.add(email);
    fresh.push({ id: `u-${randomUUID()}`, name: name.slice(0, 120), email, role, status: 'invited', college: role === 'sponsor' ? null : college || null, org: role === 'sponsor' ? college || null : null });
  });

  for (let i = 0; i < fresh.length; i += 100) await db().insert(s.users).values(fresh.slice(i, i + 100));
  const emailed = fresh.length > 0 && isMailConfigured() && String(f.get('invite')) === 'on';
  await audit(me.id, 'Imported users', `${fresh.length} account(s) from CSV`, `${skipped.length} row(s) skipped${emailed ? '; invitations emailed' : '; no invitations sent'}`);
  if (emailed) {
    const tokens = await createInviteTokens(fresh.map(u => u.id));
    after(async () => {   // ten at a time keeps a long list inside the time limit
      for (let i = 0; i < fresh.length; i += 10) await Promise.all(fresh.slice(i, i + 10).map(u => notifyInvite(u.id, tokens.get(u.id)!)));
    });
  }
  revalidatePath('/admin/users');
  return { report: { created: fresh.length, emailed, skipped } };
}

// Send the invitation again to someone who has not chosen a password yet
export async function resendInvite(f: FormData) {
  const me = await requirePermission('users.manage');
  const t = await target(String(f.get('userId') ?? ''));
  if (!t || t.status !== 'invited') return;
  const token = await createToken(t.id, 'invite');
  await audit(me.id, 'Sent invitation again', t.name);
  after(() => notifyInvite(t.id, token));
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
