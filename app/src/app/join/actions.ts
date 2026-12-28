'use server';
/* Student registration through a college's link. The account starts as "unverified" and cannot sign in until the student
   confirms the email address. The college comes from the link, never from the form. Registering does not join an event. */
import { randomUUID } from 'node:crypto';
import { after } from 'next/server';
import { and, eq, gt, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { recordAudit } from '@/lib/audit';
import { checkCaptcha, newCaptcha, type Captcha } from '@/lib/captcha';
import { collegeByCode, joinState } from '@/lib/college-join';
import { hashPassword, passwordProblem } from '@/lib/password';
import { createToken, recentTokenCount } from '@/lib/auth-tokens';
import { notifyVerifyEmail } from '@/lib/notify';

export type JoinFormState = { error?: string; fieldErrors?: Record<string, string>; ok?: string; captcha?: Captcha; values?: { name: string; email: string } };

const MAX_PER_HOUR = 40;   // new registrations through one college link in an hour

export async function registerStudent(_: JoinFormState, f: FormData): Promise<JoinFormState> {
  const code = String(f.get('code') ?? '');
  const name = String(f.get('name') ?? '').replace(/\s+/g, ' ').trim(), email = String(f.get('email') ?? '').trim().toLowerCase();
  const pw = String(f.get('password') ?? ''), again = String(f.get('again') ?? '');
  const answer = String(f.get('captchaAnswer') ?? ''), token = String(f.get('captchaToken') ?? '');
  const values = { name, email };
  const fresh = () => ({ captcha: newCaptcha(), values });

  const college = await collegeByCode(code);
  if (!college || joinState(college) !== 'ok') return { error: 'This registration link is not active. Ask your college for a new one.', ...fresh() };

  const fe: Record<string, string> = {};
  if (name.length < 2) fe.name = 'Enter your full name.';
  else if (name.length > 120) fe.name = 'Use 120 characters or fewer.';
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email) || email.length > 160) fe.email = 'Enter a valid email address.';
  const problem = passwordProblem(pw);
  if (problem) fe.password = problem; else if (pw !== again) fe.again = 'The two passwords are not the same.';
  if (f.get('agree') !== 'on') fe.agree = 'Please tick the box to continue.';
  if (!answer.trim()) fe.captchaAnswer = 'Type the answer to the sum.';
  else if (!checkCaptcha(token, answer)) fe.captchaAnswer = 'The answer is not correct. Try the new question.';
  if (Object.keys(fe).length) return { fieldErrors: fe, ...fresh() };

  const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(s.users)
    .where(and(eq(s.users.college, college.name), gt(s.users.selfRegisteredAt, new Date(Date.now() - 3600_000))));
  if (n >= MAX_PER_HOUR) return { error: 'Many students registered in the last hour. Please try again a little later.', ...fresh() };

  // The answer is the same whether or not the address is already known, so the form cannot be used to find out who has an account
  const done: JoinFormState = { ok: `We sent a link to ${email}. Open it to confirm your email address, then sign in. The email can take a few minutes; check the spam folder too.` };
  const [existing] = await db().select({ id: s.users.id, name: s.users.name, status: s.users.status, self: s.users.selfRegisteredAt }).from(s.users).where(eq(sql`lower(${s.users.email})`, email)).limit(1);
  if (existing) {
    // Someone who registered but never confirmed gets a new link. Their password is not changed by this form.
    if (existing.status === 'unverified' && existing.self && (await recentTokenCount(existing.id, 'verify')) < 3) {
      const t = await createToken(existing.id, 'verify');
      after(() => notifyVerifyEmail(existing.id, t));
    }
    return done;
  }

  const id = `u-${randomUUID()}`;
  try {
    await db().insert(s.users).values({
      id, name, email, role: 'participant', status: 'unverified', college: college.name, passwordHash: await hashPassword(pw),
      passwordChangedAt: new Date(), selfRegisteredAt: new Date(),
    });
  } catch (e) {
    console.warn('[join] insert failed (probably a double submit):', e);
    return done;
  }
  const t = await createToken(id, 'verify');
  await recordAudit({ actorId: id, action: 'Student registered', object: name, note: `${college.name}, through the college link` });
  after(() => notifyVerifyEmail(id, t));
  return done;
}
