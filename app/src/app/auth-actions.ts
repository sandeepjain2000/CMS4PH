'use server';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { and, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser, endSession, getProxy, startSession } from '@/lib/session';
import { recordAudit } from '@/lib/audit';
import { dummyHash, hashPassword, passwordProblem, verifyPassword } from '@/lib/password';
import { checkCaptcha, newCaptcha, type Captcha } from '@/lib/captcha';
import { createToken, findToken, recentTokenCount } from '@/lib/auth-tokens';
import { notifyInvite, notifyPasswordChanged, notifyPasswordReset, notifyVerifyEmail } from '@/lib/notify';

export type LoginState = { error?: string; fieldErrors?: Record<string, string>; username?: string; captcha?: Captcha };

const MAX_FAILURES = 5, LOCK_MINUTES = 15;
const BAD_CAPTCHA = 'The answer is not correct. Try the new question.';

const findUser = async (raw: string) => {
  let key = raw.toLowerCase();
  if (key === 'organiser') key = 'organizer'; // both spellings work
  const [u] = await db().select().from(s.users)
    .where(or(eq(sql`lower(${s.users.username})`, key), eq(sql`lower(${s.users.email})`, key))).limit(1);
  return u ?? null;
};

// Sign in with a username (or account email), password and the small sum
export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const raw = String(form.get('username') ?? '').trim(), password = String(form.get('password') ?? '');
  const fieldErrors: Record<string, string> = {};
  if (!raw) fieldErrors.username = 'Enter your username.';
  if (!password) fieldErrors.password = 'Enter your password.';
  const answer = String(form.get('captchaAnswer') ?? ''), token = String(form.get('captchaToken') ?? '');
  if (!answer.trim()) fieldErrors.captchaAnswer = 'Type the answer to the sum.';
  if (Object.keys(fieldErrors).length) return { fieldErrors, username: raw, captcha: newCaptcha() };
  if (!checkCaptcha(token, answer)) return { fieldErrors: { captchaAnswer: BAD_CAPTCHA }, username: raw, captcha: newCaptcha() };

  const u = await findUser(raw);
  const locked = !!u?.lockedUntil && u.lockedUntil > new Date();
  // Always check a hash, so an unknown username takes as long as a wrong password. A locked account is not even tried.
  const good = await verifyPassword(password, u?.passwordHash ?? (await dummyHash()));
  if (u && locked) {
    return { error: `Too many wrong passwords. This account is locked until ${u.lockedUntil!.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })} IST. You can also use Forgot password.`, username: raw, captcha: newCaptcha() };
  }
  if (!u || !u.passwordHash || !good) {
    // Recorded for real accounts only, so a stranger typing random names cannot fill the trail. At most 20 an hour per account.
    if (u) {
      const lockedNow = await countFailure(u.id);
      await recordFailedSignIn(u.id, u.name, lockedNow ? `Wrong password, account locked for ${LOCK_MINUTES} minutes` : 'Wrong password');
      if (lockedNow) return { error: `Too many wrong passwords. This account is locked for ${LOCK_MINUTES} minutes. You can also use Forgot password.`, username: raw, captcha: newCaptcha() };
    }
    return { error: 'The username or password is not correct.', username: raw, captcha: newCaptcha() };
  }
  if (u.status === 'unverified') {
    return { error: 'Confirm your email address first. We emailed you a link when you registered. Use Forgot password to get a new one.', username: raw, captcha: newCaptcha() };
  }
  if (u.status === 'disabled') {
    await recordFailedSignIn(u.id, u.name, 'Account is disabled');
    return { error: 'This account is disabled. Ask the organiser to enable it.', username: raw, captcha: newCaptcha() };
  }

  await db().update(s.users).set({ lastSignInAt: new Date(), failedSignIns: 0, lockedUntil: null }).where(eq(s.users.id, u.id));
  await startSession(u.id, u.sessionVersion);
  await recordAudit({ actorId: u.id, action: 'Signed in', object: u.name, note: u.role });
  redirect('/');
}

// Count a wrong password. Returns true when this one reached the limit and locked the account.
async function countFailure(userId: string): Promise<boolean> {
  try {
    const [r] = await db().update(s.users).set({
      failedSignIns: sql`case when ${s.users.failedSignIns} + 1 >= ${MAX_FAILURES} then 0 else ${s.users.failedSignIns} + 1 end`,
      lockedUntil: sql`case when ${s.users.failedSignIns} + 1 >= ${MAX_FAILURES} then now() + ${`${LOCK_MINUTES} minutes`}::interval else ${s.users.lockedUntil} end`,
    }).where(eq(s.users.id, userId)).returning({ lockedUntil: s.users.lockedUntil });
    return !!r?.lockedUntil && r.lockedUntil > new Date();
  } catch (e) { console.warn('[auth] failure count not saved:', e); return false; }
}

async function recordFailedSignIn(userId: string, name: string, why: string) {
  try {   // writing the trail must never stop the sign-in page from answering
    const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(s.auditLog)
      .where(and(eq(s.auditLog.actorId, userId), eq(s.auditLog.action, 'Sign-in failed'), gt(s.auditLog.at, new Date(Date.now() - 3600_000))));
    if (n < 20) await recordAudit({ actorId: userId, action: 'Sign-in failed', object: name, note: why });
  } catch (e) { console.warn('[audit] failed sign-in not recorded:', e); }
}

export async function signOut() {
  const u = await currentUser(), proxy = await getProxy();
  if (proxy && u) await recordAudit({ actorId: proxy.organiser.id, action: 'Ended proxy sign-in', object: u.name, note: 'Signed out' });
  else if (u) await recordAudit({ actorId: u.id, action: 'Signed out', object: u.name });
  await endSession();
  redirect('/login');
}

/* ---------- Forgot password ---------- */
export type ForgotState = { error?: string; fieldErrors?: Record<string, string>; ok?: string; captcha?: Captcha; who?: string };

// The answer is the same whether or not the account exists, so the form cannot be used to find out who has one
export async function requestReset(_: ForgotState, form: FormData): Promise<ForgotState> {
  const raw = String(form.get('who') ?? '').trim().slice(0, 160);
  const answer = String(form.get('captchaAnswer') ?? ''), token = String(form.get('captchaToken') ?? '');
  const fieldErrors: Record<string, string> = {};
  if (!raw) fieldErrors.who = 'Enter your username or email.';
  if (!answer.trim()) fieldErrors.captchaAnswer = 'Type the answer to the sum.';
  if (Object.keys(fieldErrors).length) return { fieldErrors, who: raw, captcha: newCaptcha() };
  if (!checkCaptcha(token, answer)) return { fieldErrors: { captchaAnswer: BAD_CAPTCHA }, who: raw, captcha: newCaptcha() };

  const u = await findUser(raw);
  const kind = u?.status === 'invited' ? 'invite' : u?.status === 'unverified' ? 'verify' : 'reset';
  if (u && u.status !== 'disabled' && (await recentTokenCount(u.id, kind)) < 3) {
    const t = await createToken(u.id, kind);
    await recordAudit({ actorId: u.id, action: kind === 'verify' ? 'Confirmation link requested' : 'Password reset requested', object: u.name, note: kind === 'invite' ? 'Invitation sent again' : kind === 'verify' ? 'Email confirmation sent again' : 'Link emailed' });
    after(() => (kind === 'invite' ? notifyInvite(u.id, t) : kind === 'verify' ? notifyVerifyEmail(u.id, t) : notifyPasswordReset(u.id, t)));
  }
  return { ok: 'If an account matches, we have emailed a link to choose a new password. It works for 1 hour. Check the spam folder if it does not arrive.' };
}

/* ---------- Choose a password from an emailed link (invite or reset) ---------- */
export type ResetState = { error?: string; fieldErrors?: Record<string, string> };

export async function setPasswordFromLink(_: ResetState, form: FormData): Promise<ResetState> {
  const raw = String(form.get('token') ?? ''), pw = String(form.get('password') ?? ''), again = String(form.get('again') ?? '');
  const found = await findToken(raw);
  if (!found) return { error: 'This link has expired or was already used. Ask for a new one with Forgot password.' };
  const fieldErrors: Record<string, string> = {};
  const problem = passwordProblem(pw);
  if (problem) fieldErrors.password = problem;
  else if (pw !== again) fieldErrors.again = 'The two passwords are not the same.';
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  const u = found.user, now = new Date();
  await db().batch([
    db().update(s.users).set({
      passwordHash: await hashPassword(pw), passwordChangedAt: now, sessionVersion: sql`${s.users.sessionVersion} + 1`,
      failedSignIns: 0, lockedUntil: null, status: u.status === 'invited' ? 'active' : u.status,
    }).where(eq(s.users.id, u.id)),
    db().update(s.authTokens).set({ usedAt: now }).where(and(eq(s.authTokens.userId, u.id), isNull(s.authTokens.usedAt))),
  ]);
  await recordAudit({ actorId: u.id, action: found.token.kind === 'invite' ? 'Accepted invitation' : 'Reset own password', object: u.name, note: 'Signed out everywhere' });
  if (found.token.kind === 'reset') after(() => notifyPasswordChanged(u.id, null));
  redirect('/login?notice=password-set');
}

/* ---------- Confirm the email address of a student who registered through a college link ---------- */
export type ConfirmState = { error?: string };

export async function confirmEmail(_: ConfirmState, form: FormData): Promise<ConfirmState> {
  const found = await findToken(String(form.get('token') ?? ''), ['verify']);
  if (!found) return { error: 'This link has expired or was already used. Use Forgot password on the sign-in page to get a new one.' };
  const u = found.user, now = new Date();
  await db().batch([
    db().update(s.users).set({ status: u.status === 'unverified' ? 'active' : u.status }).where(eq(s.users.id, u.id)),
    db().update(s.authTokens).set({ usedAt: now }).where(and(eq(s.authTokens.userId, u.id), eq(s.authTokens.kind, 'verify'), isNull(s.authTokens.usedAt))),
  ]);
  await recordAudit({ actorId: u.id, action: 'Confirmed email', object: u.name, note: u.college ?? '' });
  redirect('/login?notice=verified');
}