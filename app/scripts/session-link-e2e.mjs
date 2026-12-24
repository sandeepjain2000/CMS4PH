#!/usr/bin/env node
/* End-to-end test: the Teams link appears for the team as soon as the organiser gives them a judge's slot.
     npm install --no-save playwright-core        (test tool only)
     node scripts/session-link-e2e.mjs            against production
     BASE=http://localhost:3190 node scripts/session-link-e2e.mjs
   It adds one test slot (3 hours from now) to the final stage of event e1 with a booked judge, then, in a real browser:
     1. the organiser gives the slot to a team  ->  a Teams meeting exists at once (Microsoft confirms it), no button needed
     2. a member of that team opens the Sessions tab  ->  sees the time, the judge and a working Join link, and nobody else's slots
     3. the organiser gives the slot to another team  ->  the first team's meeting is deleted, a new one is made,
        the first team no longer sees a link and the second team does
   Everything is removed afterwards (slot, meetings, notices, audit rows) and the judge assignments are put back as they were.
   The judge and the team members get the real emails, as with any real assignment. */
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { neon } from '@neondatabase/serverless';

const BASE = (process.env.BASE || 'https://competition-management-ten.vercel.app').replace(/\/+$/, '');
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/)).filter(Boolean).map(m => [m[1], m[2].trim()]));
const sql = neon(env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || env.COMPETITION_DATABASE_URL);
const tcfg = JSON.parse(readFileSync('ms-teams.config.json', 'utf8'));
const graph = tcfg.entraApp.graphBaseUrl, oid = tcfg.organiser.objectId;
const EVENT = 'e1', STAGE = 'e1m4', SLOT = 'sl-test-link', JUDGE = 'u-arvind';
const started = new Date(Date.now() - 5000);

let failures = 0;
const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? `  [${x}]` : '')); if (!c) failures++; return c; };

let _tok = '';
async function G(method, path) {
  if (!_tok) _tok = (await (await fetch(tcfg.entraApp.tokenEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: tcfg.entraApp.clientId, client_secret: tcfg.entraApp.clientSecret, grant_type: 'client_credentials', scope: tcfg.entraApp.scope }) })).json()).access_token;
  return fetch(`${graph}/users/${oid}/onlineMeetings${path}`, { method, headers: { Authorization: `Bearer ${_tok}` } });
}
async function signIn(browser, username) {
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.getByLabel('Username').fill(username); await page.getByLabel('Password').fill(username + '123');
  await page.getByLabel(/Security check/).fill(String((m => +m[1] + +m[2])(/what is (\d+) \+ (\d+)\?/.exec(await page.getByText(/Security check/).first().innerText()))));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(u => !u.pathname.startsWith('/login'));
  return { ctx, page };
}

(async () => {
  console.log(`Session link end-to-end test against ${BASE}\n`);
  const teams = Object.fromEntries((await sql`select id, name from cms.teams where event_id = ${EVENT}`).map(t => [t.name, t.id]));
  const teamA = 'TEAM BLUE', teamB = 'Team Coders';   // both active
  if (!teams[teamA] || !teams[teamB]) { console.log(`needs teams "${teamA}" and "${teamB}" in event ${EVENT}`); process.exit(2); }
  const login = async team => (await sql`select u.username from cms.team_members tm join cms.users u on u.id = tm.user_id where tm.team_id = ${teams[team]} and u.username is not null and u.role = 'participant' order by u.username limit 1`)[0]?.username;
  const userA = await login(teamA), userB = await login(teamB);
  console.log(`team A = ${teamA} (member ${userA}), team B = ${teamB} (member ${userB})`);
  const assignmentsBefore = await sql`select stage_id, team_id, judge_id from cms.judge_assignments where stage_id = ${STAGE}`;
  const meetingIds = [];
  const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge', headless: !process.argv.includes('--headed') });
  try {
    const st = new Date(Date.now() + 3 * 3600_000), en = new Date(st.getTime() + 3600_000);
    await sql`insert into cms.session_slots (id, stage_id, starts_at, ends_at, judge_id) values (${SLOT}, ${STAGE}, ${st.toISOString()}, ${en.toISOString()}, ${JUDGE})`;
    const slotRow = async () => (await sql`select team_id, meet_url, graph_event_id from cms.session_slots where id = ${SLOT}`)[0];

    /* ---- 1. the organiser gives the slot to team A ---- */
    console.log('\n--- 1. The organiser gives the slot to a team');
    const org = await signIn(browser, 'organizer'), op = org.page;
    await op.goto(`${BASE}/events/${EVENT}/sessions`);
    const form = op.locator(`form:has(select[name="teamId"]):has(input[name="slotId"][value="${SLOT}"])`).first();
    await form.waitFor({ timeout: 30000 });
    await form.locator('select[name="teamId"]').selectOption({ label: teamA });
    const t0 = Date.now();
    await form.getByRole('button', { name: 'Assign' }).click();
    await op.getByText(/Team assigned/).first().waitFor({ timeout: 60000 });
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    ok(await op.getByText(/Teams link is ready/).count() > 0, 'the organiser is told the link is ready (no extra button needed)', `${secs}s`);
    const s1 = await slotRow();
    ok(s1.team_id === teams[teamA] && !!s1.meet_url && !!s1.graph_event_id, 'the slot now holds the team and a Teams link');
    if (s1.graph_event_id) meetingIds.push(s1.graph_event_id);
    const aud = (await sql`select action, object, note from cms.audit_log where event_id = ${EVENT} and action = 'Assigned team to slot' and created_at > ${started} order by created_at desc limit 1`)[0];
    ok(!!aud && aud.object === teamA, 'the assignment is in the audit trail, with the team and the time', aud ? `${aud.object}: ${aud.note}` : 'missing');
    const g1 = s1.graph_event_id ? await G('GET', `/${encodeURIComponent(s1.graph_event_id)}`) : null;
    ok(g1?.status === 200, 'Microsoft confirms the meeting exists', `HTTP ${g1?.status}`);
    let sent = null;   // the emails go out just after the page answers
    for (let i = 0; i < 10 && !sent; i++) { await new Promise(r => setTimeout(r, 2000)); sent = (await sql`select action, note from cms.audit_log where event_id = ${EVENT} and object like 'Microsoft Teams session%' and created_at > ${started} order by created_at desc limit 1`)[0]; }
    ok(sent?.action === 'Email sent', 'the join link was emailed (team members and judge)', sent?.note);
    const inboxN = (await sql`select count(*)::int n from cms.notifications where title like 'Your Microsoft Teams link%' and created_at > ${started}`)[0].n;
    ok(inboxN >= 2, 'inbox notices were created for the team and the judge', `${inboxN}`);

    /* ---- 2. a member of team A opens the Sessions tab ---- */
    console.log('\n--- 2. A team member opens the Sessions tab');
    const a = await signIn(browser, userA), ap = a.page;
    await ap.goto(`${BASE}/events/${EVENT}`);
    ok(await ap.getByRole('link', { name: 'Sessions' }).count() > 0, 'the Sessions tab is shown to the participant');
    await ap.goto(`${BASE}/events/${EVENT}/sessions`);
    await ap.getByRole('heading', { name: 'Your sessions' }).waitFor({ timeout: 30000 });
    const link = ap.getByRole('link', { name: 'Join Teams meeting' });
    ok(await link.count() >= 1, 'a Join Teams meeting link is shown');
    const hrefs = await link.evaluateAll(els => els.map(e => e.getAttribute('href')));
    ok(hrefs.includes(s1.meet_url), 'it is the link of the new session', `${hrefs.length} link(s)`);
    const body = await ap.locator('main').innerText();
    ok(/Dr\. Arvind Kulkarni/.test(body), 'the judge of the slot is named');
    ok(!/TEAM WINNER/.test(body), 'another team\'s slots are not shown');
    ok((await (await fetch(s1.meet_url, { redirect: 'manual' })).status) < 400, 'Microsoft answers the link');
    await a.ctx.close();

    /* ---- 3. the slot is given to team B ---- */
    console.log('\n--- 3. The slot is given to another team');
    await op.goto(`${BASE}/events/${EVENT}/sessions`);
    const form2 = op.locator(`form:has(select[name="teamId"]):has(input[name="slotId"][value="${SLOT}"])`).first();
    await form2.locator('select[name="teamId"]').selectOption({ label: teamB });
    await form2.getByRole('button', { name: 'Assign' }).click();
    await op.getByText(/Team assigned/).first().waitFor({ timeout: 60000 });
    const s2 = await slotRow();
    if (s2.graph_event_id) meetingIds.push(s2.graph_event_id);
    ok(s2.team_id === teams[teamB] && !!s2.meet_url && s2.meet_url !== s1.meet_url, 'a new link was made for the new team');
    const old = await G('GET', `/${encodeURIComponent(s1.graph_event_id)}`);
    ok(old.status === 404, 'the first team\'s meeting was deleted at Microsoft', `HTTP ${old.status}`);
    await org.ctx.close();
    const a2 = await signIn(browser, userA);
    await a2.page.goto(`${BASE}/events/${EVENT}/sessions`);
    await a2.page.waitForLoadState('networkidle');
    const hrefsA = await a2.page.getByRole('link', { name: 'Join Teams meeting' }).evaluateAll(els => els.map(e => e.getAttribute('href')));
    ok(!hrefsA.includes(s1.meet_url) && !hrefsA.includes(s2.meet_url), 'the first team no longer sees a link for that slot');
    await a2.ctx.close();
    if (userB) {
      const b = await signIn(browser, userB);
      await b.page.goto(`${BASE}/events/${EVENT}/sessions`);
      await b.page.getByRole('heading', { name: 'Your sessions' }).waitFor({ timeout: 30000 });
      const hrefsB = await b.page.getByRole('link', { name: 'Join Teams meeting' }).evaluateAll(els => els.map(e => e.getAttribute('href')));
      ok(hrefsB.includes(s2.meet_url), 'the second team sees the new link');
      await b.ctx.close();
    }
  } catch (e) {
    ok(false, 'the test stopped: ' + (e instanceof Error ? e.message.split('\n')[0] : e));
  } finally {
    await browser.close().catch(() => null);
    // put everything back
    const cur = (await sql`select graph_event_id from cms.session_slots where id = ${SLOT}`)[0];
    if (cur?.graph_event_id) meetingIds.push(cur.graph_event_id);
    let deleted = 0; for (const id of [...new Set(meetingIds)]) { const r = await G('DELETE', `/${encodeURIComponent(id)}`); if (r.status === 204 || r.status === 404) deleted++; }
    await sql`delete from cms.session_slots where id = ${SLOT}`;
    await sql`delete from cms.judge_assignments where stage_id = ${STAGE}`;
    for (const r of assignmentsBefore) await sql`insert into cms.judge_assignments (stage_id, team_id, judge_id) values (${r.stage_id}, ${r.team_id}, ${r.judge_id})`;
    await sql`delete from cms.notifications where created_at > ${started} and (title like 'Your Microsoft Teams link%' or title like 'Team assigned%' or title like 'Your session time%' or title like 'Microsoft Teams session%')`;
    await sql`delete from cms.audit_log where created_at > ${started} and event_id = ${EVENT} and (action in ('Created Teams meeting', 'Teams meeting not created', 'Assigned team to slot', 'Removed team from slot') or object like 'Microsoft Teams session%' or object like 'Team assigned to your slot%' or object like 'Your session is booked%')`;
    console.log(`\nclean-up: ${deleted} Teams meeting(s) deleted, test slot removed, judge assignments restored (${assignmentsBefore.length} row(s))`);
  }
  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();



