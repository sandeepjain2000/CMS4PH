#!/usr/bin/env node
/* End-to-end test of the accounts and housekeeping features, in a real browser against the live site:
     node scripts/accounts-e2e.mjs                      (production)
     BASE=http://localhost:3190 node scripts/accounts-e2e.mjs
   Covers: the sum on the sign-in form, CSV import (good rows and every kind of bad row), invitation link, forgot password,
   lockout after 5 wrong passwords, deleting and restoring stages and venues, archiving and restoring an event, the organiser
   dashboard, the profile page, the privacy page and the 404 page.
   It uses its own test accounts and a test event. No email is sent to anyone: the import has "Email each person" switched off,
   and reset links are put in the database directly. Everything it made is removed at the end. */
import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { chromium } from 'playwright-core';
import { neon } from '@neondatabase/serverless';
const BASE = (process.env.BASE || 'https://competition-management-ten.vercel.app').replace(/\/+$/, '');
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/)).filter(Boolean).map(m => [m[1], m[2].trim()]));
const sql = neon(env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || env.COMPETITION_DATABASE_URL);
const started = new Date(Date.now() - 5000);
const stamp = Date.now().toString(36);
const T_EMAIL = `e2e.student.${stamp}@example.invalid`, T_NAME = `E2E Student ${stamp}`, EV = `ev-e2e-${stamp}`;
let failures = 0;
const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? `  [${x}]` : '')); if (!c) failures++; return c; };
const sha = raw => createHash('sha256').update(raw).digest('hex');
const sumOf = async page => { const t = await page.getByText(/Security check/).first().innerText(); const m = /what is (\d+) \+ (\d+)\?/.exec(t); return String(+m[1] + +m[2]); };

async function login(browser, username, password, { answer, expectOk = true } = {}) {
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.getByLabel('Username').fill(username); await page.getByLabel('Password').fill(password);
  if (answer !== null) await page.getByLabel(/Security check/).fill(answer ?? await sumOf(page));
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (expectOk) await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 30000 }).catch(() => null);
  else await page.waitForTimeout(2500);
  return { ctx, page };
}
// Submit a wrong password on an open sign-in page and return the message shown
async function tryOnce(page, username, password) {
  await page.goto(BASE + '/login');
  await page.getByLabel('Username').fill(username); await page.getByLabel('Password').fill(password);
  await page.getByLabel(/Security check/).fill(await sumOf(page));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.locator('#login-err').waitFor({ timeout: 20000 }).catch(() => null);
  return (await page.locator('#login-err').innerText().catch(() => '')).trim();
}
const cleanup = async () => {
  await sql`delete from cms.events where id = ${EV}`;
  await sql`delete from cms.auth_tokens where user_id in (select id from cms.users where email = ${T_EMAIL})`;
  await sql`delete from cms.audit_log where created_at >= ${started} and (object like ${'%' + stamp + '%'} or note like ${'%' + stamp + '%'} or object like 'E2E Student%' or action in ('Imported users', 'Password reset requested'))`;
  await sql`delete from cms.users where email = ${T_EMAIL}`;
};

const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge', headless: !process.argv.includes('--headed') });
try {
  /* ---- the sum on the sign-in form ---- */
  console.log('\n--- Sign-in sum ---');
  const a = await login(browser, 'organizer', 'organizer123', { answer: '', expectOk: false });
  ok(a.page.url().includes('/login') && await a.page.getByText('Type the answer to the sum.').count() > 0, 'an empty answer is refused');
  await a.ctx.close();
  const b = await login(browser, 'organizer', 'organizer123', { answer: '999', expectOk: false });
  ok(b.page.url().includes('/login') && await b.page.getByText('The answer is not correct').count() > 0, 'a wrong answer is refused, even with the right password');
  await b.ctx.close();
  const org = await login(browser, 'organizer', 'organizer123'); const p = org.page;
  ok(!p.url().includes('/login'), 'the right answer signs the organiser in');

  /* ---- dashboard ---- */
  console.log('\n--- Dashboard ---');
  await p.goto(BASE + '/');
  ok(await p.getByRole('heading', { name: 'Dashboard' }).count() > 0 && await p.getByText('Needs your attention').count() > 0, 'the organiser sees the dashboard');
  ok(await p.getByText('Live events').count() > 0 && await p.getByText('Certificates uploaded').count() > 0, 'the dashboard shows its numbers');
  ok(await p.getByText('Coming next for you').count() === 0, 'the old "Coming next" text is gone');

  /* ---- CSV import ---- */
  console.log('\n--- CSV import ---');
  await p.goto(BASE + '/admin/users/import');
  const csv = ['name,email,role,college', `${T_NAME},${T_EMAIL},student,Westbridge Institute of Technology`, 'Duplicate Person,alias1@placementhub.online,student,Somewhere', 'Bad Role,bad.role@example.invalid,wizard,Somewhere', 'No College,no.college@example.invalid,student,', 'Bad Mail,not-an-email,student,Somewhere'].join('\n');
  await p.locator('#csv-text').fill(csv);
  const box = p.getByLabel('Email each person a link to choose a password'); if (await box.isChecked().catch(() => false)) await box.uncheck();
  await p.getByRole('button', { name: 'Import' }).click();
  await p.getByText('account created').or(p.getByText('accounts created')).first().waitFor({ timeout: 30000 }).catch(() => null);
  const rep = await p.locator('[role=status] .alert').innerText().catch(() => '');
  ok(/1 account created/.test(rep), 'one valid row is created', rep.split('\n')[0]);
  ok(/Row 3.*already exists/.test(rep), 'a duplicate email is skipped with a reason');
  ok(/Row 4.*wizard/.test(rep), 'an unknown role is skipped with a reason');
  ok(/Row 5.*College is required/.test(rep), 'a student without a college is skipped');
  ok(/Row 6.*Email address is not valid/.test(rep), 'a bad email is skipped');
  const [row] = await sql`select id, status, password_hash, participant_code from cms.users where email = ${T_EMAIL}`;
  ok(row?.status === 'invited' && row.password_hash === null, 'the new account is invited and has no password');
  ok(!!row?.participant_code, 'it got a participant ID', row?.participant_code);
  await p.goto(BASE + '/admin/users?tab=students');
  ok(await p.getByText(T_NAME).count() > 0 && await p.getByRole('button', { name: /Send invitation/ }).count() > 0, 'Users page lists the invited student with "Send invitation"');

  /* ---- invitation link ---- */
  console.log('\n--- Invitation link ---');
  const raw = randomBytes(32).toString('base64url');
  await sql`insert into cms.auth_tokens (id, user_id, kind, token_hash, expires_at) values (${'tk-e2e-' + stamp}, ${row.id}, 'invite', ${sha(raw)}, now() + interval '1 hour')`;
  const anon = await browser.newContext(), q = await anon.newPage();
  await q.goto(BASE + '/reset-password?token=' + raw);
  ok(await q.getByRole('heading', { name: /Welcome/ }).count() > 0, 'the link opens the "choose a password" page');
  await q.getByLabel('New password').fill('short'); await q.getByLabel('Type it again').fill('short');
  await q.getByRole('button', { name: /Save password/ }).click();
  await q.locator('.errt').first().waitFor({ timeout: 15000 }).catch(() => null);
  ok(await q.getByText('Use at least 8 characters.').count() > 0, 'a short password is refused');
  await q.getByLabel('New password').fill('Pass12345'); await q.getByLabel('Type it again').fill('Different123');
  await q.getByRole('button', { name: /Save password/ }).click();
  await q.locator('.errt', { hasText: 'not the same' }).waitFor({ timeout: 15000 }).catch(() => null);
  ok(await q.getByText('The two passwords are not the same.').count() > 0, 'two different entries are refused');
  await q.getByLabel('New password').fill('Pass12345'); await q.getByLabel('Type it again').fill('Pass12345');
  await q.getByRole('button', { name: /Save password/ }).click();
  await q.waitForURL(u => u.pathname === '/login', { timeout: 30000 }).catch(() => null);
  ok(q.url().includes('/login') && await q.getByText('Your password is saved').count() > 0, 'saving sends the person to sign in, with a confirmation');
  await q.goto(BASE + '/reset-password?token=' + raw);
  ok(await q.getByText('This link no longer works').count() > 0, 'the same link cannot be used twice');
  const [after] = await sql`select status from cms.users where id = ${row.id}`;
  ok(after.status === 'active', 'the account is now active');
  await anon.close();
  const s1 = await login(browser, T_EMAIL, 'Pass12345');
  ok(!s1.page.url().includes('/login'), 'the new student signs in with email and the chosen password');
  await s1.page.goto(BASE + '/account/profile');
  await s1.page.getByLabel('Name').fill(T_NAME + ' Renamed'); await s1.page.getByRole('button', { name: 'Save' }).click();
  await s1.page.getByText('Your name is saved').waitFor({ timeout: 15000 }).catch(() => null);
  const [nm] = await sql`select name from cms.users where id = ${row.id}`;
  ok(nm.name === T_NAME + ' Renamed', 'the profile page changes the name');
  const [h1] = [await s1.page.goto(BASE + '/').then(() => s1.page.getByRole('heading', { level: 1 }).innerText())];
  ok(h1.includes('Renamed') && await s1.page.getByRole('heading', { name: 'Dashboard' }).count() === 0, 'a student sees the new name and no dashboard');
  await s1.ctx.close();

  /* ---- lockout ---- */
  console.log('\n--- Lockout ---');
  const probe = await (await browser.newContext()).newPage();
  const msgs = [];
  for (let i = 1; i <= 5; i++) msgs.push(await tryOnce(probe, T_EMAIL, 'Wrong' + i + '99'));
  ok(msgs.slice(0, 4).every(m => m.includes('not correct')), 'four wrong passwords get the normal message');
  ok(/locked for 15 minutes/.test(msgs[4]), 'the fifth locks the account', msgs[4]);
  const locked = await tryOnce(probe, T_EMAIL, 'Pass12345');
  ok(/locked until/.test(locked), 'even the right password is refused while locked', locked);
  const [lk] = await sql`select locked_until, failed_sign_ins from cms.users where id = ${row.id}`;
  ok(!!lk.locked_until && new Date(lk.locked_until) > new Date(), 'the lock is stored');
  const [lockAudit] = await sql`select count(*)::int n from cms.audit_log where action = 'Sign-in failed' and note like '%locked%' and created_at >= ${started}`;
  ok(lockAudit.n >= 1, 'the lock is in the audit trail');

  /* ---- forgot password ---- */
  console.log('\n--- Forgot password ---');
  await probe.goto(BASE + '/forgot-password');
  await probe.getByLabel('Username or email').fill('nobody.' + stamp + '@example.invalid');
  await probe.getByLabel(/Security check/).fill(await sumOf(probe));
  await probe.getByRole('button', { name: 'Email me a link' }).click();
  await probe.getByText('If an account matches').waitFor({ timeout: 20000 }).catch(() => null);
  const unknownMsg = await probe.locator('[role=status]').innerText().catch(() => '');
  ok(unknownMsg.includes('If an account matches'), 'an unknown address gets the same neutral answer');
  await probe.goto(BASE + '/forgot-password');
  await probe.getByLabel('Username or email').fill(T_EMAIL);
  await probe.getByLabel(/Security check/).fill('1');
  await probe.getByRole('button', { name: 'Email me a link' }).click();
  await probe.getByText('The answer is not correct').waitFor({ timeout: 20000 }).catch(() => null);
  ok(await probe.getByText('The answer is not correct').count() > 0, 'a wrong sum is refused on this form too');
  const [t0] = await sql`select count(*)::int n from cms.auth_tokens where user_id = ${row.id} and kind = 'reset'`;
  ok(t0.n === 0, 'no link was created without the right sum');
  // The real request would email example.invalid, which cannot receive. Put a link in directly, as the email would carry it.
  const raw2 = randomBytes(32).toString('base64url');
  await sql`insert into cms.auth_tokens (id, user_id, kind, token_hash, expires_at) values (${'tk-e2e2-' + stamp}, ${row.id}, 'reset', ${sha(raw2)}, now() + interval '1 hour')`;
  await probe.goto(BASE + '/reset-password?token=' + raw2);
  ok(await probe.getByRole('heading', { name: 'Choose a new password' }).count() > 0, 'a reset link opens the new-password page');
  await probe.getByLabel('New password').fill('Fresh45678'); await probe.getByLabel('Type it again').fill('Fresh45678');
  await probe.getByRole('button', { name: 'Save new password' }).click();
  await probe.waitForURL(u => u.pathname === '/login', { timeout: 30000 }).catch(() => null);
  const [un] = await sql`select locked_until, failed_sign_ins from cms.users where id = ${row.id}`;
  ok(un.locked_until === null && un.failed_sign_ins === 0, 'resetting the password lifts the lock');
  const s2 = await login(browser, T_EMAIL, 'Fresh45678');
  ok(!s2.page.url().includes('/login'), 'the new password signs in');
  await s2.ctx.close();
  const old = await login(browser, T_EMAIL, 'Pass12345', { expectOk: false });
  ok(old.page.url().includes('/login'), 'the old password no longer works');
  await old.ctx.close();

  /* ---- stages: delete, undo ---- */
  console.log('\n--- Stages and archive ---');
  await sql`insert into cms.events (id, name, status, starts_on, ends_on, organiser_id) values (${EV}, ${'E2E Archive Test ' + stamp}, 'draft', '2027-03-01', '2027-03-10', 'u-kavita')`;
  for (const [i, n] of [[1, 'Alpha'], [2, 'Bravo'], [3, 'Charlie']]) await sql`insert into cms.stages (id, event_id, seq, name, opens_at, deadline_at) values (${`st-e2e-${stamp}-${i}`}, ${EV}, ${i}, ${n + ' ' + stamp}, ${`2027-03-0${i}T05:00:00Z`}, ${`2027-03-0${i}T11:00:00Z`})`;
  const seqs = async () => (await sql`select name, seq from cms.stages where event_id = ${EV} and deleted_at is null order by seq`).map(r => `${r.seq}:${r.name.split(' ')[0]}`).join(',');
  await p.goto(BASE + `/events/${EV}`);
  await p.locator('details.reject', { hasText: 'Bravo' }).locator('summary').click();
  await p.getByRole('button', { name: 'Delete stage' }).click();
  await p.getByRole('heading', { name: 'Deleted stages' }).waitFor({ timeout: 20000 }).catch(() => null);
  ok(await p.getByRole('heading', { name: 'Deleted stages' }).count() > 0, 'a deleted stage appears under "Deleted stages"');
  ok(await seqs() === '1:Alpha,2:Charlie', 'the later stage moved up', await seqs());
  const [kept] = await sql`select count(*)::int n from cms.stages where event_id = ${EV}`;
  ok(kept.n === 3, 'the stage row is kept (soft delete)');
  await p.getByRole('button', { name: /Restore Bravo/ }).click();
  await p.getByRole('heading', { name: 'Deleted stages' }).waitFor({ state: 'detached', timeout: 20000 }).catch(() => null);
  ok(await seqs() === '1:Alpha,2:Bravo,3:Charlie', 'Restore puts it back in its old place', await seqs());

  /* ---- archive ---- */
  await p.getByRole('button', { name: 'Archive this event' }).click();
  await p.waitForURL(u => u.search.includes('status=archived'), { timeout: 20000 }).catch(() => null);
  ok(await p.getByText('E2E Archive Test ' + stamp).count() > 0, 'the archived event shows in the Archived tab');
  await p.goto(BASE + '/events');
  ok(await p.getByText('E2E Archive Test ' + stamp).count() === 0, 'and not in the main list');
  await p.goto(BASE + `/events/${EV}`);
  ok(await p.getByText('This event is archived').count() > 0, 'the organiser can still open it, with an archived notice');
  await p.getByRole('button', { name: 'Restore event' }).click();
  await p.getByText('This event is archived').waitFor({ state: 'detached', timeout: 20000 }).catch(() => null);
  await p.goto(BASE + '/events');
  ok(await p.getByText('E2E Archive Test ' + stamp).count() > 0, 'Restore event brings it back to the main list');

  /* ---- venues ---- */
  console.log('\n--- Venues ---');
  await sql`insert into cms.venues (id, event_id, label, address) values (${'vn-e2e-' + stamp}, ${EV}, ${'E2E Hall ' + stamp}, 'Nowhere Road')`;
  await p.goto(BASE + `/events/${EV}/venues`);
  ok(await p.getByText('E2E Hall ' + stamp).count() > 0, 'the venue is listed');
  await p.getByRole('button', { name: 'Remove' }).first().click();
  await p.getByRole('heading', { name: 'Removed venues' }).waitFor({ timeout: 20000 }).catch(() => null);
  ok(await p.getByRole('heading', { name: 'Removed venues' }).count() > 0, 'a removed venue moves to "Removed venues"');
  await p.getByRole('button', { name: /Restore E2E Hall/ }).click();
  await p.getByRole('heading', { name: 'Removed venues' }).waitFor({ state: 'detached', timeout: 20000 }).catch(() => null);
  const [vn] = await sql`select deleted_at from cms.venues where id = ${'vn-e2e-' + stamp}`;
  ok(vn.deleted_at === null, 'Restore brings the venue back');

  /* ---- public pages ---- */
  console.log('\n--- Public pages ---');
  const pub = await (await browser.newContext()).newPage();
  const r404 = await pub.goto(BASE + '/no-such-page-' + stamp);
  ok(r404.status() === 404 && await pub.getByText('We could not find that page').count() > 0, 'an unknown address shows the custom 404 page', String(r404.status()));
  await pub.goto(BASE + '/privacy');
  ok(await pub.getByRole('heading', { name: 'Privacy policy' }).count() > 0, 'the privacy policy opens without signing in');
  await pub.goto(BASE + '/login');
  ok(await pub.getByRole('link', { name: 'Privacy policy' }).count() > 0 && await pub.getByRole('link', { name: 'Forgot password?' }).count() > 0, 'the sign-in page links to the policy and to forgot password');
  const exp = await pub.goto(BASE + '/events');
  ok(pub.url().includes('/login') && !pub.url().includes('expired'), 'a signed-out visit goes to sign-in without the "session ended" note');
  await org.ctx.close();
} catch (e) {
  console.log('FAIL unexpected error: ' + (e?.stack || e)); failures++;
} finally {
  await browser.close();
  await cleanup().catch(e => console.log('cleanup problem: ' + e.message));
}
console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
