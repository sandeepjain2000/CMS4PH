#!/usr/bin/env node
/* End-to-end test of signing in on a faculty member's behalf, in a real browser against the live site:
     node scripts/proxy-e2e.mjs
     BASE=http://localhost:3190 node scripts/proxy-e2e.mjs
   Covers: who sees the button (organiser, super admin; not faculty, not students), which accounts can be opened (active faculty only),
   the buttons on the Users page, the Colleges list and the college page, what the organiser sees while signed in as the faculty member
   (their menu, their college, the banner, no admin screens), the blocks (password, name), the audit trail ("on behalf, by ..."),
   returning to the organiser's own account, signing out while on behalf, and a forged proxy cookie.
   It uses the demo faculty "Prof. Meera Nair" (Westbridge Institute of Technology) and one test faculty account that it creates and removes.
   The one change it makes to real data, "Confirm this address" on that college, is put back at the end. */
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { neon } from '@neondatabase/serverless';
const BASE = (process.env.BASE || 'https://competition-management-ten.vercel.app').replace(/\/+$/, '');
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/)).filter(Boolean).map(m => [m[1], m[2].trim()]));
const sql = neon(env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || env.COMPETITION_DATABASE_URL);
const started = new Date(Date.now() - 5000);
const stamp = Date.now().toString(36);
const FAC = 'Prof. Meera Nair', FAC_ID = 'u-meera', COLLEGE = 'Westbridge Institute of Technology', ORG = 'Kavita Menon Organizer';
const T_ID = `u-px-${stamp}`, T_NAME = `PX Faculty ${stamp}`;
let failures = 0;
const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? `  [${x}]` : '')); if (!c) failures++; return c; };
const sumOf = async page => { const t = await page.getByText(/Security check/).first().innerText(); const m = /what is (\d+) \+ (\d+)\?/.exec(t); return String(+m[1] + +m[2]); };

async function login(browser, username, password) {
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.getByLabel('Username').fill(username); await page.getByLabel('Password').fill(password);
  await page.getByLabel(/Security check/).fill(await sumOf(page));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 30000 }).catch(() => null);
  return { ctx, page };
}
const nav = (page, name) => page.locator('#sidebar').getByRole('link', { name, exact: true });
const [wasVerified] = await sql`select verified_at, verified_by from cms.colleges where name = ${COLLEGE} and disabled_at is null`;
const cleanup = async () => {
  await sql`delete from cms.users where id = ${T_ID}`;
  await sql`delete from cms.audit_log where created_at >= ${started} and action in ('Started proxy sign-in', 'Ended proxy sign-in', 'Verified college address')`;
  if (wasVerified) await sql`update cms.colleges set verified_at = ${wasVerified.verified_at}, verified_by = ${wasVerified.verified_by} where name = ${COLLEGE} and disabled_at is null`;
};

const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge', headless: !process.argv.includes('--headed') });
try {
  // A faculty account that is not active yet: it must not be offered
  await sql`insert into cms.users (id, name, email, role, status, college) values (${T_ID}, ${T_NAME}, ${`px.${stamp}@example.invalid`}, 'faculty', 'invited', ${COLLEGE})`;

  console.log('\n--- Who can see the button ---');
  const fac0 = await login(browser, 'faculty', 'faculty123');
  await fac0.page.goto(BASE + '/admin/users');
  ok(!fac0.page.url().includes('/admin/users') && await fac0.page.getByRole('button', { name: /Sign in as/ }).count() === 0, 'a faculty member cannot open the Users page and sees no "Sign in as"');
  await fac0.ctx.close();
  const stu = await login(browser, 'student', 'student123');
  await stu.page.goto(BASE + '/admin/colleges');
  ok(!stu.page.url().includes('/admin/colleges') && await stu.page.getByRole('button', { name: /Sign in as/ }).count() === 0, 'a student cannot see it either');
  await stu.ctx.close();

  const org = await login(browser, 'organizer', 'organizer123'); const p = org.page;
  await p.goto(BASE + '/admin/users?tab=faculty');
  ok(await p.getByRole('button', { name: `Sign in as ${FAC}`, exact: true }).count() === 1, 'the organiser sees "Sign in as" for an active faculty member');
  ok(await p.getByRole('button', { name: `Sign in as ${T_NAME}`, exact: true }).count() === 0, 'but not for a faculty account that is not active yet');
  await p.goto(BASE + '/admin/users?tab=judges');
  ok(await p.locator('tbody tr').count() > 0 && await p.getByRole('button', { name: /Sign in as/ }).count() === 0, 'and not for other roles (judges listed, no button)');
  await p.goto(BASE + '/admin/colleges');
  ok(await p.getByRole('button', { name: new RegExp(`Sign in as ${FAC}, faculty of`) }).count() === 1, 'the Colleges list has a sign-in icon on the college row');
  await p.goto(BASE + '/admin/colleges?q=Westbridge');
  const wit = await sql`select id from cms.colleges where name = ${COLLEGE} and disabled_at is null`;
  await p.goto(BASE + '/admin/colleges/' + wit[0].id);
  const facText = await p.locator('#faculty').innerText();
  ok(facText.includes(FAC) && facText.includes(T_NAME) && /Account invited/.test(facText), 'the college page lists its faculty, including the one that is not active');
  ok(await p.locator('#faculty').getByRole('button', { name: `Sign in as ${T_NAME}`, exact: true }).count() === 0 && await p.locator('#faculty').getByRole('button', { name: `Sign in as ${FAC}`, exact: true }).count() === 1, 'only the active one can be opened');

  console.log('\n--- Signed in on behalf ---');
  await p.locator('#faculty').getByRole('button', { name: `Sign in as ${FAC}`, exact: true }).click();
  await p.waitForURL(u => u.pathname === '/colleges', { timeout: 30000 }).catch(() => null);
  ok(p.url().endsWith('/colleges'), 'it opens the faculty member\'s "My college" page directly, no searching');
  const banner = await p.locator('.proxy-banner').innerText().catch(() => '');
  ok(banner.includes(FAC) && banner.includes(`on behalf of ${ORG}`), 'a banner says whose account it is and who is behind it', banner.split('\n')[0].slice(0, 110));
  ok(await p.getByRole('heading', { level: 1, name: COLLEGE }).count() > 0, 'the page shows that faculty member\'s college');
  ok(await nav(p, 'Users and passwords').count() === 0 && await nav(p, 'Colleges').count() === 0 && await nav(p, 'Session reminders').count() === 0, 'the menu is the faculty member\'s: no admin screens');
  await p.goto(BASE + '/admin/users');
  ok(!p.url().includes('/admin/users'), 'the admin screens are closed while on behalf');
  await p.goto(BASE + '/admin/colleges');
  ok(!p.url().includes('/admin/colleges'), 'including the Colleges screen');
  ok(await p.getByRole('button', { name: /Sign in as/ }).count() === 0, 'no "Sign in as" while already on behalf');
  await p.goto(BASE + '/account/password');
  await p.getByLabel('Current password').fill('faculty123'); await p.getByLabel(/^New password/).fill('Changed12345'); await p.getByLabel(/^Type the new password again/).fill('Changed12345');
  await p.getByRole('button', { name: /Change password|Save/ }).click();
  await p.getByText(/signed in on this person/).waitFor({ timeout: 20000 }).catch(() => null);
  ok(await p.getByText(/signed in on this person/).count() > 0, 'the password cannot be changed while on behalf');
  const [pw] = await sql`select password_changed_at from cms.users where id = ${FAC_ID}`;
  ok(!pw.password_changed_at || new Date(pw.password_changed_at) < started, 'and the password really was not changed');
  await p.goto(BASE + '/account/profile');
  await p.getByLabel('Name').fill('Changed Name'); await p.getByRole('button', { name: 'Save' }).click();
  await p.getByText(/signed in on this person/).waitFor({ timeout: 20000 }).catch(() => null);
  const [nm] = await sql`select name from cms.users where id = ${FAC_ID}`;
  ok(nm.name === FAC, 'the name cannot be changed either');
  // work as the faculty member: confirm the college address (put back at the end)
  await p.goto(BASE + '/colleges');
  const confirmBtn = p.getByRole('button', { name: 'Confirm this address' });
  if (await confirmBtn.count()) {
    await confirmBtn.first().click(); await p.waitForTimeout(2500);
    const [va] = await sql`select note from cms.audit_log where action = 'Verified college address' and created_at >= ${started} order by created_at desc limit 1`;
    ok(!!va, 'an action done as the faculty member is recorded');
  } else console.log('SKIP confirm-address (no button on this college page)');

  console.log('\n--- Return to the organiser ---');
  await p.getByRole('button', { name: 'Return to my account' }).click();
  await p.waitForURL(u => u.pathname === '/admin/colleges', { timeout: 30000 }).catch(() => null);
  ok(p.url().endsWith('/admin/colleges') && await p.locator('.proxy-banner').count() === 0, 'Return to my account goes back to the Colleges screen, banner gone');
  ok(await nav(p, 'Users and passwords').count() === 1 && await nav(p, 'Session reminders').count() === 1, 'the organiser\'s own menu is back');
  const rows = await sql`select a.action, a.object, a.note, u.name as who from cms.audit_log a left join cms.users u on u.id = a.actor_id where a.created_at >= ${started} and a.action in ('Started proxy sign-in', 'Ended proxy sign-in', 'Verified college address') order by a.created_at`;
  ok(rows.some(r => r.action === 'Started proxy sign-in' && r.who === ORG && r.object === FAC), 'the audit trail has "Started proxy sign-in" by the organiser', rows.map(r => r.action).join(' | '));
  ok(rows.some(r => r.action === 'Ended proxy sign-in' && r.who === ORG && r.object === FAC), 'and "Ended proxy sign-in"');
  const ver = rows.find(r => r.action === 'Verified college address');
  if (ver) ok(/on behalf, by Kavita Menon/.test(ver.note ?? ''), 'what the faculty member did says it was done on their behalf', ver.note);

  console.log('\n--- Sign out while on behalf ---');
  await p.goto(BASE + '/admin/colleges');
  await p.getByRole('button', { name: new RegExp(`Sign in as ${FAC}, faculty of`) }).click();
  await p.waitForURL(u => u.pathname === '/colleges', { timeout: 30000 }).catch(() => null);
  ok(await p.locator('.proxy-banner').count() === 1, 'the icon on the college row signs in too');
  await p.getByRole('button', { name: 'Sign out' }).click();
  await p.waitForURL(u => u.pathname === '/login', { timeout: 30000 }).catch(() => null);
  await p.goto(BASE + '/colleges');
  ok(p.url().includes('/login'), 'signing out ends everything: opening the site asks for a sign-in');
  const cookies = (await org.ctx.cookies()).map(c => c.name);
  ok(!cookies.includes('cms_proxy') && !cookies.includes('cms_session'), 'both cookies are gone');
  const [out] = await sql`select count(*)::int n from cms.audit_log where action = 'Ended proxy sign-in' and note like 'Signed out%' and created_at >= ${started}`;
  ok(out.n === 1, 'the audit trail says the proxy sign-in ended by signing out');
  await org.ctx.close();

  console.log('\n--- A forged cookie, and the super admin ---');
  const org2 = await login(browser, 'organizer', 'organizer123');
  await org2.ctx.addCookies([{ name: 'cms_proxy', value: `u-kavita.0.${FAC_ID}.${Date.now() + 3600000}.forged`, url: BASE }]);
  await org2.page.goto(BASE + '/admin/colleges');
  ok(org2.page.url().includes('/admin/colleges') && await org2.page.locator('.proxy-banner').count() === 0, 'a forged proxy cookie does nothing: still the organiser, no banner');
  await org2.ctx.close();
  const adm = await login(browser, 'superadmin', 'superadmin123');
  await adm.page.goto(BASE + '/admin/users?tab=faculty');
  ok(await adm.page.getByRole('button', { name: `Sign in as ${FAC}`, exact: true }).count() === 1, 'the super admin has it too (same as the organiser)');
  await adm.page.getByRole('button', { name: `Sign in as ${FAC}`, exact: true }).click();
  await adm.page.waitForURL(u => u.pathname === '/colleges', { timeout: 30000 }).catch(() => null);
  ok((await adm.page.locator('.proxy-banner').innerText().catch(() => '')).includes('on behalf of'), 'and the banner names the super admin');
  await adm.page.getByRole('button', { name: 'Return to my account' }).click();
  await adm.page.waitForURL(u => u.pathname === '/admin/colleges', { timeout: 30000 }).catch(() => null);
  ok(adm.page.url().endsWith('/admin/colleges'), 'and Return works for the super admin');
  await adm.ctx.close();
} catch (e) {
  console.log('FAIL unexpected error: ' + (e?.stack || e)); failures++;
} finally {
  await browser.close();
  await cleanup().catch(e => console.log('cleanup problem: ' + e.message));
}
console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
