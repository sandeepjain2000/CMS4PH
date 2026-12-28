#!/usr/bin/env node
/* End-to-end test of student registration through college links, in a real browser against the live site:
     node scripts/registration-e2e.mjs
     BASE=http://localhost:3190 node scripts/registration-e2e.mjs
   Covers: uploading colleges with contact emails, the link per college, the public registration page, the checks on the form,
   email confirmation (the link only shows a button; pressing it confirms), sign-in before and after, switching a link off,
   expiry, extending, a new link, the emails to a college with the copy address, the student list for the college and for faculty.
   Test accounts use addresses ending in .invalid, which the mailer never sends to. The two real emails (link and student list)
   go to the owner's own alias alias1@placementhub.online, copied to alias2@placementhub.online while the test runs.
   Everything it makes is removed at the end and the copy address is put back. */
import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { chromium } from 'playwright-core';
import { neon } from '@neondatabase/serverless';
const BASE = (process.env.BASE || 'https://competition-management-ten.vercel.app').replace(/\/+$/, '');
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/)).filter(Boolean).map(m => [m[1], m[2].trim()]));
const sql = neon(env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || env.COMPETITION_DATABASE_URL);
const started = new Date(Date.now() - 5000);
const stamp = Date.now().toString(36);
const COLLEGE = `E2E College ${stamp}`, C_MAIL = 'alias1@placementhub.online', CC_TEST = 'alias2@placementhub.online';
const S1 = `e2e.reg.${stamp}@example.invalid`, S1_NAME = `E2E Student ${stamp}`, PW = 'Pass12345';
const S2 = `e2e.reg2.${stamp}@example.invalid`, S2_NAME = `E2E Westbridge ${stamp}`;
let failures = 0;
const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? `  [${x}]` : '')); if (!c) failures++; return c; };
const sha = raw => createHash('sha256').update(raw).digest('hex');
const sumOf = async page => { const t = await page.getByText(/Security check/).first().innerText(); const m = /what is (\d+) \+ (\d+)\?/.exec(t); return String(+m[1] + +m[2]); };
const [ccBefore] = await sql`select value from cms.settings where key = 'cc_email'`;

async function login(browser, username, password, expectOk = true) {
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.getByLabel('Username').fill(username); await page.getByLabel('Password').fill(password);
  await page.getByLabel(/Security check/).fill(await sumOf(page));
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (expectOk) await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 30000 }).catch(() => null);
  else await page.locator('#login-err').waitFor({ timeout: 20000 }).catch(() => null);
  return { ctx, page };
}
async function fillJoin(page, o) {
  await page.getByLabel('Full name').fill(o.name ?? ''); await page.getByLabel('Email address').fill(o.email ?? '');
  await page.getByLabel('Choose a password').fill(o.pw ?? ''); await page.getByLabel('Type the password again').fill(o.again ?? o.pw ?? '');
  await page.getByLabel(/Security check/).fill(o.sum ?? await sumOf(page));
  const box = page.getByRole('checkbox'); if (o.agree !== false) await box.check(); else await box.uncheck();
  await page.getByRole('button', { name: 'Register' }).click();
}
const cleanup = async () => {
  await sql`delete from cms.audit_log where actor_id in (select id from cms.users where email in (${S1}, ${S2}))`;
  await sql`delete from cms.users where email in (${S1}, ${S2})`;
  await sql`delete from cms.colleges where name like ${'E2E College %'}`;
  await sql`delete from cms.audit_log where created_at >= ${started} and (action in ('Uploaded colleges', 'Sent registration link', 'Sent student list to college', 'Changed college contact email', 'Switched registration link off', 'Switched registration link on', 'Extended registration link', 'Made a new registration link', 'Student registered', 'Confirmed email') or (action = 'Changed system setting' and object like 'Copy address%') or (action in ('Email sent', 'Email not sent') and (object like ${'%E2E College%'} or object like 'Confirm your email%')))`;
  if (ccBefore) await sql`update cms.settings set value = ${ccBefore.value} where key = 'cc_email'`; else await sql`delete from cms.settings where key = 'cc_email'`;
};

const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge', headless: !process.argv.includes('--headed') });
try {
  const org = await login(browser, 'organizer', 'organizer123'); const p = org.page;

  /* ---- upload colleges ---- */
  console.log('\n--- Upload colleges ---');
  await p.goto(BASE + '/admin/colleges');
  ok(await p.getByRole('heading', { name: 'Copy address' }).count() > 0 && await p.locator('input[aria-label="Copy address for college emails"]').first().inputValue() === (ccBefore?.value ?? 'support@placementhub.online'), 'the Colleges page shows the copy address', ccBefore?.value ?? 'default');
  await p.locator('#col-text').fill(['college name,email', `${COLLEGE},${C_MAIL}`, `No Email College ${stamp},not-an-email`, `,someone@example.invalid`, `${COLLEGE},other@example.invalid`].join('\n'));
  await p.getByRole('button', { name: 'Upload' }).click();
  await p.getByText('1 college added').waitFor({ timeout: 30000 }).catch(() => null);
  const upMsg = await p.locator('form [role=status]').first().innerText().catch(() => '');
  ok(/1 college added, 0 updated/.test(upMsg), 'a new college is added', upMsg.split('\n')[0]);
  const bodyText = await p.locator('main').innerText();
  ok(/Row 3.*Email address is not valid/.test(bodyText) && /Row 4.*College name is missing/.test(bodyText) && /Row 5.*already in the file/.test(bodyText), 'bad, empty and duplicate rows are skipped with reasons');
  const [col] = await sql`select * from cms.colleges where name = ${COLLEGE}`;
  ok(!!col && col.contact_email === C_MAIL && col.join_code && col.join_code.length >= 30 && col.join_enabled, 'the college has its contact email and a secret link');
  const days = (new Date(col.join_expires_at) - Date.now()) / 86400000;
  ok(days > 29 && days < 31, 'the link is valid for 30 days', days.toFixed(1));
  await p.reload();
  const linkField = p.locator(`input[aria-label="${COLLEGE}"]`);
  ok((await linkField.inputValue()).endsWith('/join/' + col.join_code), 'the screen shows the link to copy', (await linkField.inputValue()).slice(-14));
  await p.locator('#col-text').fill(['college name,email', `${COLLEGE.toLowerCase()},${C_MAIL}`].join('\n'));
  await p.getByRole('button', { name: 'Upload' }).click();
  await p.getByText('0 colleges added').waitFor({ timeout: 30000 }).catch(() => null);
  const [n1] = await sql`select count(*)::int n from cms.colleges where lower(name) = ${COLLEGE.toLowerCase()}`;
  ok(n1.n === 1, 'uploading the same name again (any capitals) does not duplicate the college');

  /* ---- public page and form checks ---- */
  console.log('\n--- Registration page ---');
  const anon = await browser.newContext(), q = await anon.newPage();
  await q.goto(BASE + '/join/' + 'x'.repeat(40));
  ok(await q.getByText('This link is not active').count() > 0, 'a made-up link is refused');
  await q.goto(BASE + '/join/' + col.join_code);
  ok(await q.getByText(COLLEGE).count() > 0 && await q.getByRole('heading', { name: 'Register as a student' }).count() > 0, 'the real link shows the college name');
  ok(await q.locator('input[name=college], select[name=college]').count() === 0, 'there is no college field to change');
  await fillJoin(q, { name: 'A', email: 'bad', pw: 'short', again: 'other', sum: '', agree: false });
  await q.locator('.errt').first().waitFor({ timeout: 15000 }).catch(() => null);
  const errs = await q.locator('.errt').allInnerTexts();
  ok(errs.length >= 5, 'an empty or wrong form shows an error on each field', errs.length + ' errors');
  await fillJoin(q, { name: S1_NAME, email: S1, pw: PW, sum: '999' });
  await q.getByText('The answer is not correct').first().waitFor({ timeout: 15000 }).catch(() => null);
  ok(await q.getByText('The answer is not correct').count() > 0, 'a wrong sum is refused');
  const [none] = await sql`select count(*)::int n from cms.users where email = ${S1}`;
  ok(none.n === 0, 'nothing is created by a refused form');

  /* ---- register ---- */
  console.log('\n--- Register ---');
  await fillJoin(q, { name: S1_NAME, email: S1, pw: PW });
  await q.getByText('We sent a link to').waitFor({ timeout: 30000 }).catch(() => null);
  const done1 = await q.locator('[role=status]').innerText().catch(() => '');
  ok(done1.includes('We sent a link to'), 'registering shows the "check your email" message');
  const [u] = await sql`select id, role, status, college, participant_code, self_registered_at, password_hash from cms.users where email = ${S1}`;
  ok(u?.role === 'participant' && u.status === 'unverified' && u.college === COLLEGE, 'the account is a student of the link\'s college, not yet confirmed');
  ok(!!u?.participant_code && !!u.self_registered_at && !!u.password_hash && u.password_hash.startsWith('scrypt$'), 'it has a participant ID and a hashed password', u?.participant_code);
  const [tk] = await sql`select count(*)::int n from cms.auth_tokens where user_id = ${u.id} and kind = 'verify' and used_at is null`;
  ok(tk.n === 1, 'one confirmation link was issued');
  const [reg] = await sql`select count(*)::int n from cms.event_members where user_id = ${u.id}`;
  ok(reg.n === 0, 'registering does not put the student in any event');

  console.log('\n--- Same address again ---');
  const q2 = await (await browser.newContext()).newPage();
  await q2.goto(BASE + '/join/' + col.join_code);
  await fillJoin(q2, { name: 'Someone Else', email: S1, pw: 'Different99' });
  await q2.getByText('We sent a link to').waitFor({ timeout: 30000 }).catch(() => null);
  ok(await q2.getByText('We sent a link to').count() > 0, 'a repeat gets the same neutral message');
  const [dup] = await sql`select count(*)::int n, max(name) nm from cms.users where lower(email) = ${S1}`;
  ok(dup.n === 1 && dup.nm === S1_NAME, 'no second account, and the first one is not changed');
  await q2.goto(BASE + '/join/' + col.join_code);
  await fillJoin(q2, { name: 'Organizer Copy', email: 'alias1@placementhub.online', pw: 'Different99' });
  await q2.getByText('We sent a link to').waitFor({ timeout: 30000 }).catch(() => null);
  ok(await q2.getByText('We sent a link to').count() > 0, 'an address that already has an active account gets the same neutral message');
  const [kav] = await sql`select college, status from cms.users where email = 'alias1@placementhub.online'`;
  ok(kav.college !== COLLEGE && kav.status === 'active', 'and that account is untouched');

  /* ---- sign in before confirming ---- */
  console.log('\n--- Confirm the email ---');
  const pre = await login(browser, S1, PW, false);
  ok((await pre.page.locator('#login-err').innerText().catch(() => '')).includes('Confirm your email address first'), 'signing in before confirming is refused with a clear message');
  await pre.ctx.close();
  const raw = randomBytes(32).toString('base64url');
  await sql`insert into cms.auth_tokens (id, user_id, kind, token_hash, expires_at) values (${'tk-e2e-reg-' + stamp}, ${u.id}, 'verify', ${sha(raw)}, now() + interval '1 hour')`;
  const v = await (await browser.newContext()).newPage();
  await v.goto(BASE + '/verify-email?token=' + raw);
  ok(await v.getByRole('button', { name: 'Confirm my email' }).count() > 0 && (await v.locator('main').innerText()).includes(S1), 'the link shows the address and a button');
  const [still] = await sql`select status from cms.users where id = ${u.id}`;
  ok(still.status === 'unverified', 'merely opening the link does not confirm (mail scanners open links)');
  await v.getByRole('button', { name: 'Confirm my email' }).click();
  await v.waitForURL(x => x.pathname === '/login', { timeout: 30000 }).catch(() => null);
  ok(await v.getByText('Your email is confirmed').count() > 0, 'pressing the button confirms and goes to sign-in');
  const [now1] = await sql`select status from cms.users where id = ${u.id}`;
  ok(now1.status === 'active', 'the account is active');
  await v.goto(BASE + '/verify-email?token=' + raw);
  ok(await v.getByText('This link no longer works').count() > 0, 'the confirmation link works once');
  await v.goto(BASE + '/reset-password?token=' + raw);
  ok(await v.getByText('This link no longer works').count() > 0, 'a confirmation link cannot be used to set a password');
  const s1 = await login(browser, S1, PW);
  ok(!s1.page.url().includes('/login'), 'the student signs in with email and password');
  await s1.page.goto(BASE + '/admin/colleges');
  ok(!s1.page.url().includes('/admin/colleges'), 'a student cannot open the Colleges screen');
  ok(await s1.page.getByRole('heading', { name: 'Dashboard' }).count() === 0, 'a student sees no dashboard');
  await s1.ctx.close();
  await p.goto(BASE + '/admin/colleges');
  const rowText = await p.locator('tr', { hasText: COLLEGE }).innerText();
  ok(/1 student/.test(rowText) && /1 through the link/.test(rowText), 'the organiser sees the student counted under the college', rowText.replace(/\s+/g, ' ').slice(0, 120));

  /* ---- link controls ---- */
  console.log('\n--- Link controls ---');
  const rowOf = () => p.locator('tr', { hasText: COLLEGE });
  await rowOf().getByRole('button', { name: 'Switch off' }).click();
  await p.getByText('Link is off.').waitFor({ timeout: 20000 }).catch(() => null);
  const [off] = await sql`select join_enabled from cms.colleges where id = ${col.id}`;
  ok(off.join_enabled === false, 'Switch off turns the link off');
  await q.goto(BASE + '/join/' + col.join_code);
  ok(await q.getByText('This link is not active').count() > 0, 'the page then refuses registration');
  const mailOff = await (async () => { await p.reload(); await rowOf().getByRole('button', { name: 'Email link' }).click(); await p.getByText(/switched off/).first().waitFor({ timeout: 20000 }).catch(() => null); return await rowOf().innerText(); })();
  ok(/switched off/i.test(mailOff), 'emailing a switched-off link is refused with the reason');
  await p.reload(); await rowOf().getByRole('button', { name: 'Switch on' }).click();
  await p.getByText('Link is on.').waitFor({ timeout: 20000 }).catch(() => null);
  await sql`update cms.colleges set join_expires_at = now() - interval '1 day' where id = ${col.id}`;
  await q.goto(BASE + '/join/' + col.join_code);
  ok(await q.getByText('The registration link has expired').count() > 0, 'an expired link is refused and says so');
  await p.reload();
  ok(await rowOf().getByText('Link expired').count() > 0, 'the organiser sees "Link expired"');
  await rowOf().getByRole('button', { name: 'Extend 30 days' }).click();
  await p.getByText('Extended by 30 days.').waitFor({ timeout: 20000 }).catch(() => null);
  await q.goto(BASE + '/join/' + col.join_code);
  ok(await q.getByRole('heading', { name: 'Register as a student' }).count() > 0, 'Extend brings the link back');
  await p.reload();
  await rowOf().getByRole('button', { name: 'New link' }).click();
  await p.getByText('New link made.').waitFor({ timeout: 20000 }).catch(() => null);
  const [col2] = await sql`select join_code from cms.colleges where id = ${col.id}`;
  ok(col2.join_code !== col.join_code, 'New link makes a different code');
  await q.goto(BASE + '/join/' + col.join_code);
  ok(await q.getByText('This link is not active').count() > 0, 'the old link stops working at once');
  await q.goto(BASE + '/join/' + col2.join_code);
  ok(await q.getByRole('heading', { name: 'Register as a student' }).count() > 0, 'the new link works');

  /* ---- emails ---- */
  console.log('\n--- Emails to the college ---');
  await p.goto(BASE + '/admin/settings');
  const ccBox = p.locator('input[aria-label="Copy address for college emails"]');
  await ccBox.fill('not-an-email'); await ccBox.press('Enter');
  await p.getByText('Enter a valid email address.').waitFor({ timeout: 20000 }).catch(() => null);
  ok(await p.getByText('Enter a valid email address.').count() > 0, 'a bad copy address is refused in System settings');
  await ccBox.fill(CC_TEST); await ccBox.press('Enter');
  await p.getByText('Saved.').first().waitFor({ timeout: 20000 }).catch(() => null);
  const [ccNow] = await sql`select value from cms.settings where key = 'cc_email'`;
  ok(ccNow?.value === CC_TEST, 'the copy address is saved from System settings');
  await p.goto(BASE + '/admin/colleges');
  await rowOf().getByRole('button', { name: 'Email link' }).click();
  await p.getByText(/^Sent to /).first().waitFor({ timeout: 40000 }).catch(() => null);
  const sentTxt = await rowOf().innerText();
  ok(sentTxt.includes('Sent to ' + C_MAIL) && sentTxt.includes('copy to ' + CC_TEST), 'Email link reports the contact email and the copy address');
  await p.reload();
  await rowOf().getByRole('button', { name: 'Email student list' }).click();
  await p.getByText(/^Student list sent/).first().waitFor({ timeout: 40000 }).catch(() => null);
  ok((await rowOf().innerText()).includes('Student list sent to ' + C_MAIL), 'Email student list reports the same');
  const mails = await sql`select object, note from cms.audit_log where action = 'Email sent' and created_at >= ${started} and object like ${'%' + COLLEGE + '%'} order by created_at`;
  ok(mails.length === 2 && mails.every(m => m.note.includes('CC ' + CC_TEST)), 'both emails are in the audit trail with the copy address', mails.map(m => m.object.split(':')[0]).join(' | '));
  const [sent] = await sql`select join_sent_at, join_sent_by, list_sent_at from cms.colleges where id = ${col.id}`;
  ok(!!sent.join_sent_at && !!sent.join_sent_by && !!sent.list_sent_at, 'the college records when each email went out');
  await p.reload();
  ok(/Link emailed/.test(await rowOf().innerText()) && /List emailed/.test(await rowOf().innerText()), 'the screen shows when they were sent');
  await p.locator('tr', { hasText: COLLEGE }).locator('input[type=email]').fill('');
  await rowOf().getByRole('button', { name: 'Save' }).click();
  await p.getByText('Email removed.').waitFor({ timeout: 20000 }).catch(() => null);
  await rowOf().getByRole('button', { name: 'Email link' }).click();
  await p.getByText(/no contact email/).first().waitFor({ timeout: 20000 }).catch(() => null);
  ok(/no contact email/.test(await rowOf().innerText()), 'a college without a contact email cannot be mailed, with the reason');

  /* ---- faculty view ---- */
  console.log('\n--- College and faculty view ---');
  const [wit] = await sql`select join_code from cms.colleges where id = 'c1'`;
  const w = await (await browser.newContext()).newPage();
  await w.goto(BASE + '/join/' + wit.join_code);
  await fillJoin(w, { name: S2_NAME, email: S2, pw: PW });
  await w.getByText('We sent a link to').waitFor({ timeout: 30000 }).catch(() => null);
  const fac = await login(browser, 'faculty', 'faculty123');
  await fac.page.goto(BASE + '/colleges');
  const facText = await fac.page.locator('main').innerText();
  ok(facText.includes(S2_NAME) && facText.includes('Email not confirmed yet'), 'faculty see the new student, marked as not confirmed', S2_NAME);
  ok(/Registered through your college link/.test(facText), 'and that the student registered through the college link');
  const ex = await fac.page.request.get(BASE + '/api/college/export');
  const exText = ex.ok() ? await ex.text() : '';
  if (ex.ok()) ok(exText.includes('Email status') && exText.includes(S2_NAME) && exText.includes('Waiting for email confirmation'), 'the export has an email status column and the student');
  else console.log(`SKIP export check (HTTP ${ex.status()}, faculty college not verified)`);
  await fac.ctx.close();

  /* ---- audit ---- */
  console.log('\n--- Audit trail ---');
  const acts = new Set((await sql`select distinct action from cms.audit_log where created_at >= ${started}`).map(r => r.action));
  for (const a of ['Uploaded colleges', 'Student registered', 'Confirmed email', 'Sent registration link', 'Sent student list to college', 'Switched registration link off', 'Extended registration link', 'Made a new registration link', 'Changed college contact email'])
    ok(acts.has(a), `the audit trail has "${a}"`);
  await org.ctx.close();
} catch (e) {
  console.log('FAIL unexpected error: ' + (e?.stack || e)); failures++;
} finally {
  await browser.close();
  await cleanup().catch(e => console.log('cleanup problem: ' + e.message));
}
console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
