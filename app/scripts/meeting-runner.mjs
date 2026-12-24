#!/usr/bin/env node
/* Guided test runner for creating a Microsoft Teams meeting.

   It runs the same path twice: first straight against Microsoft Graph (no app involved), then through the live app
   exactly as the organiser does (sign in, open Sessions, press "Create Teams meeting"). Each step says what it proves,
   and when one fails it says what that means and what to do. The first failing layer tells you where the fault is.

     node scripts/meeting-runner.mjs                  both layers, against production
     node scripts/meeting-runner.mjs --graph-only     Microsoft only, no app, no emails, no data touched
     node scripts/meeting-runner.mjs --step           pause before every step (press Enter)
     node scripts/meeting-runner.mjs --watch 30       retry the Graph create every minute for 30 minutes
     node scripts/meeting-runner.mjs --slot sl-2214   use this slot for the app test (default: first free one)
     node scripts/meeting-runner.mjs --keep           keep the meeting made by the app test (default: delete it)
     node scripts/meeting-runner.mjs --base http://localhost:3000 --event e1 --user organizer

   Settings come from ms-teams.config.json or .env.local (MS_*), the database from .env.local. Nothing secret is printed.
   The app test creates one real meeting and emails its team and judge (a failed create sends nothing). It deletes the
   meeting and clears the slot afterwards, unless --keep. Exit code 0 = every step passed. */
import { existsSync, readFileSync } from 'node:fs';
import readline from 'node:readline/promises';

/* ---------- options ---------- */
const argv = process.argv.slice(2);
const flag = n => argv.includes('--' + n);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const BASE = opt('base', 'https://competition-management-ten.vercel.app').replace(/\/+$/, '');
const EVENT = opt('event', 'e1'), USER = opt('user', 'organizer'), SLOT = opt('slot', ''), WATCH = Number(opt('watch', 0));

/* ---------- settings (never printed) ---------- */
const parseEnv = f => existsSync(f) ? Object.fromEntries(readFileSync(f, 'utf8').split(/\r?\n/).map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/)).filter(Boolean).map(m => [m[1], m[2].trim()])) : {};
const env = { ...parseEnv('.env.local'), ...Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(MS_|DATABASE_URL|COMPETITION_DATABASE_URL)/.test(k))) };
const file = existsSync('ms-teams.config.json') ? JSON.parse(readFileSync('ms-teams.config.json', 'utf8')) : {};
const cfg = {
  tenant: env.MS_TENANT_ID || file.tenant?.id || '', client: env.MS_CLIENT_ID || file.entraApp?.clientId || '', secret: env.MS_CLIENT_SECRET || file.entraApp?.clientSecret || '',
  upn: env.MS_ORGANIZER_USER || file.organiser?.upn || '', oid: env.MS_ORGANIZER_ID || file.organiser?.objectId || '',
  graph: (env.MS_GRAPH_BASE || file.entraApp?.graphBaseUrl || 'https://graph.microsoft.com/v1.0').replace(/\/+$/, ''),
  policy: file.teamsApplicationAccessPolicy?.name || 'PlacementHubMeetingPolicy',
};
const DB_URL = env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || env.COMPETITION_DATABASE_URL || '';

/* ---------- output and step engine ---------- */
const results = [], toDelete = [];
let stepNo = 0, rl = null;
const TOTAL = flag('graph-only') ? 6 : 12;
const line = (s = '') => console.log(s);
async function step(title, proves, fn) {
  stepNo++;
  line(`\nSTEP ${stepNo} of ${TOTAL}: ${title}`);
  line(`  proves: ${proves}`);
  if (flag('step') && process.stdin.isTTY) { rl ??= readline.createInterface({ input: process.stdin, output: process.stdout }); await rl.question('  press Enter to run this step... '); }
  let r;
  try { r = await fn(); } catch (e) { r = { ok: false, detail: 'unexpected error: ' + (e instanceof Error ? e.message : e) }; }
  if (r.skip) { line(`  SKIP  ${r.detail}`); results.push({ title, status: 'skip' }); return r; }
  line(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.detail ?? ''}`);
  if (!r.ok) { if (r.means) line(`  means: ${r.means}`); if (r.todo) line(`  do:    ${r.todo}`); }
  results.push({ title, status: r.ok ? 'pass' : 'fail' });
  return r;
}
const skip = why => ({ skip: true, detail: why });

/* ---------- Microsoft Graph ---------- */
let token = '';
const H = () => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
const meetings = `${cfg.graph}/users/${cfg.oid}/onlineMeetings`;
const jsonOf = async r => r.json().catch(() => null);
const errOf = (r, d) => d?.error ? `${d.error.code ?? ''} ${(d.error.message ?? '').slice(0, 90)}`.trim() : `HTTP ${r.status}`;
async function getToken() {
  const body = new URLSearchParams({ client_id: cfg.client, client_secret: cfg.secret, grant_type: 'client_credentials', scope: 'https://graph.microsoft.com/.default' });
  const r = await fetch(`https://login.microsoftonline.com/${cfg.tenant}/oauth2/v2.0/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const d = await jsonOf(r);
  return { ok: r.ok && !!d?.access_token, token: d?.access_token, error: d?.error_description?.split('\r\n')[0] ?? `HTTP ${r.status}` };
}
async function createMeeting(extra = {}, minutesAhead = 3 * 24 * 60) {
  const start = new Date(Date.now() + minutesAhead * 60_000);
  const r = await fetch(meetings, { method: 'POST', headers: H(), body: JSON.stringify({ subject: 'CMS runner test (deleted at once)', startDateTime: start.toISOString(), endDateTime: new Date(start.getTime() + 900_000).toISOString(), ...extra }) });
  const d = await jsonOf(r);
  if (r.ok && d?.id) toDelete.push(d.id);
  return { r, d };
}
const deleteMeeting = async id => (await fetch(`${meetings}/${id}`, { method: 'DELETE', headers: H() })).status;

/* ---------- database (cleanup and slot lookup only) ---------- */
async function sql() {
  if (!DB_URL) return null;
  const { neon } = await import('@neondatabase/serverless');
  return neon(DB_URL);
}

/* ---------- app helpers (no-JavaScript form posts, as in smoke.mjs) ---------- */
const hiddenOf = form => { const out = {}; for (const m of form.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) { const n = (m[0].match(/name="([^"]*)"/) || [])[1], v = (m[0].match(/value="([^"]*)"/) || [])[1] ?? ''; if (n) out[n.replace(/&amp;/g, '&')] = v.replace(/&quot;/g, '"').replace(/&amp;/g, '&'); } return out; };
const formsOf = html => html.match(/<form[\s\S]*?<\/form>/g) || [];
const cookieOf = res => ((res.headers.get('set-cookie') || '').match(/cms_session=[^;]*/) || [''])[0];
const decode = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
async function postForm(path, fields, cookie) {
  const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fetch(BASE + path, { method: 'POST', body: fd, redirect: 'manual', headers: { origin: new URL(BASE).origin, ...(cookie ? { cookie } : {}) } });
}
const getPage = (path, cookie) => fetch(BASE + path, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const joinLinks = html => new Set([...html.matchAll(/href="(https:\/\/teams\.microsoft\.com\/l\/meetup-join\/[^"]+)"/g)].map(m => decode(m[1])));

/* ---------- the advice shown when creating fails but reading works ---------- */
function adviceFor9037() {
  line('\n----------------------------------------------------------------------------');
  line('WHAT THIS RESULT MEANS');
  line('  Sign-in works and an existing meeting can be read, so the Entra app, its secret and the');
  line('  permission are fine. Microsoft Teams itself refuses to CREATE a meeting for the organiser');
  line('  (InternalServerError 9037), whatever the request body. Our code is not involved.');
  line('  Likely causes, most likely first:');
  line('   1. Transient Microsoft fault, or the Teams service still provisioning the organiser.');
  line('      Run:  node scripts/meeting-runner.mjs --graph-only --watch 60   (retries every minute)');
  line('   2. The organiser lost or changed their Teams licence, or it was assigned recently');
  line('      (provisioning can take a few hours). Check: Microsoft 365 admin centre > Users >');
  line(`      ${cfg.upn || 'the organiser'} > Licences and apps: a plan with Microsoft Teams must be ON.`);
  line('   3. The application access policy is missing, not assigned to this user or still propagating');
  line('      (up to 30 minutes, sometimes longer). In Teams PowerShell:');
  line('        Connect-MicrosoftTeams');
  line(`        Get-CsApplicationAccessPolicy -Identity ${cfg.policy} | Format-List Identity,AppIds`);
  line(`        Grant-CsApplicationAccessPolicy -PolicyName ${cfg.policy} -Identity ${cfg.oid}`);
  line('      (AppIds must contain the app client id from ms-teams.config.json.)');
  line('   4. The organiser must be a work or school account with Teams, not a personal account.');
  line('  Until it is fixed, sessions that already have a meeting link keep working.');
  line('----------------------------------------------------------------------------');
}

/* ---------- watch mode ---------- */
async function watch(minutes) {
  line(`Watch mode: trying to create a Teams meeting every minute for up to ${minutes} minutes.`);
  const t = await getToken(); if (!t.ok) { line('FAIL  cannot sign in: ' + t.error); process.exit(1); } token = t.token;
  for (let i = 0; i <= minutes; i++) {
    const { r, d } = await createMeeting();
    const stamp = new Date().toLocaleTimeString();
    if (r.ok) { line(`${stamp}  PASS  meeting created: Microsoft recovered after ~${i} minute(s)`); for (const id of toDelete) await deleteMeeting(id); process.exit(0); }
    line(`${stamp}  still failing: ${errOf(r, d)}`);
    if (i < minutes) await new Promise(res => setTimeout(res, 60_000));
    if (i % 5 === 4) { const n = await getToken(); if (n.ok) token = n.token; }
  }
  line(`\nStill failing after ${minutes} minutes. See the causes above; check the licence and the policy.`);
  adviceFor9037(); process.exit(1);
}

/* ====================================== main ====================================== */
(async () => {
  line('Guided test: creating a Microsoft Teams meeting');
  line(`Organiser: ${cfg.upn || '(not set)'}   Graph: ${cfg.graph}   App: ${flag('graph-only') ? '(skipped)' : BASE}`);
  if (WATCH > 0) return watch(WATCH);

  /* ---- Layer 1: Microsoft Graph, no app ---- */
  line('\n=== LAYER 1: Microsoft Graph directly (no app involved) ===');
  const s1 = await step('Settings are complete', 'tenant, client id, secret and the organiser object id (a GUID) are all set', async () => {
    const missing = [['tenant id', cfg.tenant], ['client id', cfg.client], ['client secret', cfg.secret], ['organiser email', cfg.upn]].filter(([, v]) => !v).map(([n]) => n);
    if (missing.length) return { ok: false, detail: 'missing: ' + missing.join(', '), todo: 'set MS_* in .env.local or ms-teams.config.json' };
    if (!/^[0-9a-f-]{36}$/i.test(cfg.oid)) return { ok: false, detail: 'organiser object id is not a GUID', means: 'the Online Meetings API does not accept an email address', todo: 'set MS_ORGANIZER_ID to the organiser\'s Entra object id' };
    return { ok: true, detail: `all set (secret ${cfg.secret.length} characters, organiser id ${cfg.oid.slice(0, 8)}...)` };
  });
  const s2 = await step('Sign in to Microsoft', 'the client secret is valid and the app has the Online Meetings permission', async () => {
    if (!s1.ok) return skip('needs step 1');
    const t = await getToken();
    if (!t.ok) return { ok: false, detail: t.error.slice(0, 160), means: /AADSTS7000215|AADSTS7000222/.test(t.error) ? 'the client secret is wrong or has expired' : 'Microsoft refused the sign-in', todo: 'create a new secret in Entra ID > App registrations > Certificates & secrets and update MS_CLIENT_SECRET on Vercel' };
    token = t.token;
    const roles = JSON.parse(Buffer.from(t.token.split('.')[1], 'base64url').toString()).roles ?? [];
    return roles.includes('OnlineMeetings.ReadWrite.All') ? { ok: true, detail: `signed in; permissions: ${roles.join(', ')}` }
      : { ok: false, detail: `signed in but the token has only: ${roles.join(', ') || 'no permissions'}`, todo: 'add OnlineMeetings.ReadWrite.All (application) and grant admin consent' };
  });
  let db = null; try { db = await sql(); } catch { /* optional */ }
  const s3 = await step('Read a meeting made earlier', 'the application access policy lets the app reach the organiser (read side)', async () => {
    if (!s2.ok) return skip('needs step 2');
    if (!db) return skip('no database settings in .env.local, cannot look up an earlier meeting');
    const [row] = await db`select id, graph_event_id gid from cms.session_slots where graph_event_id is not null order by starts_at desc limit 1`;
    if (!row) return skip('no earlier meeting exists yet');
    const r = await fetch(`${meetings}/${row.gid}`, { headers: H() }), d = await jsonOf(r);
    return r.ok ? { ok: true, detail: `meeting of slot ${row.id} read back (HTTP 200)` }
      : { ok: false, detail: errOf(r, d), means: r.status === 403 ? 'Microsoft blocks the app for this organiser' : 'the meeting could not be read', todo: `grant the application access policy: Grant-CsApplicationAccessPolicy -PolicyName ${cfg.policy} -Identity ${cfg.oid}` };
  });
  let created = null;
  const s4 = await step('Create a test meeting (plain)', 'Microsoft Teams will create a meeting for the organiser', async () => {
    if (!s2.ok) return skip('needs step 2');
    const { r, d } = await createMeeting();
    if (r.ok) { created = d; return { ok: true, detail: `HTTP 201, join link ${d.joinWebUrl ? 'present' : 'MISSING'}` }; }
    const is9037 = /9037|InternalServerError/.test(errOf(r, d));
    return { ok: false, detail: `HTTP ${r.status}: ${errOf(r, d)}`, means: is9037 ? 'Teams is failing on its side (see the explanation at the end)' : 'Microsoft refused the request', todo: is9037 ? 'run with --watch to see whether it recovers' : 'read the message above' };
  });
  const s5 = await step('Create with the app\'s meeting settings', 'no lobby, everyone presents, recording on: Microsoft accepts and keeps these settings', async () => {
    if (!s4.ok) return skip('needs step 4');
    const { r, d } = await createMeeting({ lobbyBypassSettings: { scope: 'everyone', isDialInBypassEnabled: true }, allowedPresenters: 'everyone', recordAutomatically: true });
    if (!r.ok) return { ok: false, detail: errOf(r, d) };
    const back = await jsonOf(await fetch(`${meetings}/${d.id}`, { headers: H() }));
    const good = back?.lobbyBypassSettings?.scope === 'everyone' && back?.allowedPresenters === 'everyone' && back?.recordAutomatically === true;
    return { ok: good, detail: good ? 'settings read back as set' : `read back: lobby=${back?.lobbyBypassSettings?.scope} presenters=${back?.allowedPresenters} record=${back?.recordAutomatically}` };
  });
  await step('Delete the test meetings', 'no test meetings are left in the organiser\'s account', async () => {
    if (!toDelete.length) return skip('nothing was created');
    const codes = []; for (const id of toDelete.splice(0)) codes.push(await deleteMeeting(id));
    return { ok: codes.every(c => c === 204), detail: `deleted ${codes.length} (HTTP ${[...new Set(codes)].join(', ')})` };
  });
  if (s2.ok && s3.ok !== false && !s4.ok && !s4.skip && /9037|InternalServerError/.test(s4.detail ?? '')) adviceFor9037();

  /* ---- Layer 2: the live app ---- */
  if (!flag('graph-only')) {
    line('\n=== LAYER 2: the live app, as the organiser uses it ===');
    let cookie = '';
    const a1 = await step(`Sign in to the app as "${USER}"`, 'the app is reachable and the demo organiser can sign in', async () => {
      const lp = await (await fetch(BASE + '/login')).text();
      const form = formsOf(lp).find(f => f.includes('name="password"'));
      if (!form) return { ok: false, detail: 'sign-in form not found', todo: 'check the --base address' };
      const cm = /what is (\d+) \+ (\d+)\?/.exec(lp), r = await postForm('/login', { ...hiddenOf(form), username: USER, password: USER + '123', captchaAnswer: cm ? String(+cm[1] + +cm[2]) : '' });
      cookie = cookieOf(r);
      return { ok: !!cookie, detail: cookie ? 'signed in' : 'sign-in refused', todo: cookie ? undefined : 'use --user with an organiser account whose password is username + 123' };
    });
    const a2 = await step('App connection test', 'the app itself (on Vercel) can sign in to Microsoft and create a meeting', async () => {
      if (!a1.ok) return skip('needs step 7');
      const html = await (await getPage('/admin/integrations', cookie)).text();
      const form = formsOf(html).find(f => f.includes('Test Microsoft Teams connection'));
      if (!form) return skip('this account cannot open Integrations (needs the admin role)');
      const out = await (await postForm('/admin/integrations', hiddenOf(form), cookie)).text();
      const msg = decode((out.match(/class="alert (?:ok|red)[^>]*>[\s\S]*?<div>([^<]+)<\/div>/) || [])[1] || '(no message)');
      return { ok: msg.startsWith('Connected'), detail: msg.slice(0, 230) };
    });
    let slot = null, sessionsPath = `/events/${EVENT}/sessions`, before = new Set(), hadMeet = false;
    const a3 = await step('Pick a session slot to test', 'a slot with a booked judge and an assigned team, still without a meeting', async () => {
      if (!a1.ok) return skip('needs step 7');
      const html = await (await getPage(sessionsPath, cookie)).text();
      before = joinLinks(html);
      const forms = formsOf(html).filter(f => f.includes('Create Teams meeting')).map(hiddenOf).filter(h => h.slotId);
      slot = SLOT ? forms.find(h => h.slotId === SLOT) : forms[0];
      if (!slot) return { ok: false, detail: SLOT ? `slot ${SLOT} has no "Create Teams meeting" button` : 'no slot is waiting for a meeting', means: 'every upcoming slot with a team already has a meeting, or none has a team and a judge yet', todo: 'assign a team to a booked slot on the Sessions page, then run again' };
      if (db) { const [r] = await db`select meet_url, graph_event_id from cms.session_slots where id = ${slot.slotId}`; hadMeet = !!r?.meet_url; }
      return { ok: true, detail: `slot ${slot.slotId} of event ${slot.eventId}` };
    });
    const a4 = await step('Press "Create Teams meeting"', 'the app creates the meeting through Microsoft and saves the link', async () => {
      if (!a3.ok) return skip('needs step 9');
      const out = await (await postForm(sessionsPath, slot, cookie)).text();
      const m = out.match(/>\s*((?:Teams meeting created|Microsoft Teams:)[^<]*)</);
      const msg = decode(m?.[1] ?? '(no message shown)');
      const ok = /Teams meeting created/.test(out);
      return { ok, detail: msg.slice(0, 260), means: ok ? undefined : 'the app reached Microsoft and Microsoft refused (the message above is what the organiser sees)', todo: ok ? undefined : 'compare with layer 1: if layer 1 failed too, the cause is on the Microsoft side' };
    });
    let newLink = '';
    const a5 = await step('The Join Teams link appears and works', 'the saved link is shown on the Sessions page and Microsoft answers it', async () => {
      if (!a4.ok) return skip('needs step 10');
      const html = await (await getPage(sessionsPath, cookie)).text();
      newLink = [...joinLinks(html)].find(l => !before.has(l)) ?? '';
      if (!newLink) return { ok: false, detail: 'no new Join Teams link on the page' };
      const r = await fetch(newLink, { redirect: 'manual' });
      return { ok: r.status < 400, detail: `link shown; Microsoft answers HTTP ${r.status}` };
    });
    await step('Clean up', 'the test leaves the slot and the organiser account as they were', async () => {
      if (!a4.ok) return skip('nothing to clean');
      if (flag('keep')) return skip('--keep: the meeting stays on the slot');
      if (hadMeet) return skip('the slot already had a meeting before the test; left alone');
      if (!db) return { ok: false, detail: 'no database settings, cannot clear the slot', todo: 'clear meet_url and graph_event_id of the slot by hand' };
      const [row] = await db`select graph_event_id gid from cms.session_slots where id = ${slot.slotId}`;
      let code = '-'; if (row?.gid && token) code = await deleteMeeting(row.gid);
      await db`update cms.session_slots set meet_url = null, graph_event_id = null where id = ${slot.slotId} and meet_url is not null`;
      return { ok: true, detail: `Teams meeting deleted (HTTP ${code}); slot ${slot.slotId} cleared. The emails already sent cannot be recalled.` };
    });
  }

  /* ---- summary ---- */
  const c = s => results.filter(r => r.status === s).length;
  line('\n============================== SUMMARY ==============================');
  results.forEach((r, i) => line(`  ${String(i + 1).padStart(2)}. ${r.status === 'pass' ? 'PASS' : r.status === 'fail' ? 'FAIL' : 'skip'}  ${r.title}`));
  line(`\n  ${c('pass')} passed, ${c('fail')} failed, ${c('skip')} skipped`);
  rl?.close();
  if (db === null && !flag('graph-only')) line('  (note: no database settings found, so earlier-meeting and cleanup steps were limited)');
  process.exit(c('fail') ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
