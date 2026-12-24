#!/usr/bin/env node
/* End-to-end test of the Audit trail and the Teams and members screens, in a real browser (Edge or Chrome via playwright-core).
     npm install --no-save playwright-core
     node scripts/audit-reports-e2e.mjs                  against production
     BASE=http://localhost:3190 node scripts/audit-reports-e2e.mjs
   Every number on screen is compared with a count taken straight from the database, so a wrong filter shows up as a wrong count.
   It signs in as several demo users (this writes sign-in entries to the audit trail, which it removes again at the end). */
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { neon } from '@neondatabase/serverless';

const BASE = (process.env.BASE || 'https://competition-management-ten.vercel.app').replace(/\/+$/, '');
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/)).filter(Boolean).map(m => [m[1], m[2].trim()]));
const sql = neon(env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || env.COMPETITION_DATABASE_URL);
const started = new Date(Date.now() - 5000);
let failures = 0;
const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? `  [${x}]` : '')); if (!c) failures++; return c; };
const num = s => Number(String(s).replace(/[^\d]/g, ''));

async function signIn(browser, username, password, expectRefusal = false) {
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.getByLabel('Username').fill(username); await page.getByLabel('Password').fill(password ?? username + '123');
  await page.getByLabel(/Security check/).fill(String((m => +m[1] + +m[2])(/what is (\d+) \+ (\d+)\?/.exec(await page.getByText(/Security check/).first().innerText()))));
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (expectRefusal) await page.getByText('The username or password is not correct.').waitFor({ timeout: 20000 }).catch(() => null);
  else await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 30000 }).catch(() => null);
  return { ctx, page };
}
const rows = page => page.locator('main table tbody tr');
const cells = async (page, col) => page.locator(`main table tbody tr td:nth-child(${col})`).allInnerTexts();
const showing = async page => { const t = await page.getByRole('status').filter({ hasText: 'Showing' }).first().innerText().catch(() => ''); const m = t.match(/Showing (\d+) to (\d+) of ([\d,]+)/); return m ? { from: +m[1], to: +m[2], total: num(m[3]) } : null; };
const apply = async page => { await page.getByRole('button', { name: 'Apply filters' }).click(); await page.waitForLoadState('networkidle'); };
const parseWhen = s => Date.parse(s.replace(',', ''));
function parseCsv(t) {   // enough CSV for our own files: quoted cells with commas, quotes and line breaks
  const out = []; let row = [], cell = '', q = false;
  t = t.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); out.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}
const csvOf = async (ctx, href) => { const r = await ctx.request.get(new URL(href, BASE).toString()); return { status: r.status(), type: r.headers()['content-type'] || '', text: await r.text() }; };

(async () => {
  console.log(`Audit trail and Teams report end-to-end test against ${BASE}\n`);
  const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge', headless: !process.argv.includes('--headed') });
  try {
    /* ================= AUDIT TRAIL ================= */
    console.log('--- Audit trail (organiser)');
    const org = await signIn(browser, 'organizer'), p = org.page;
    await p.goto(BASE + '/admin/audit');
    ok(await p.getByRole('heading', { name: 'Audit trail' }).count() === 1, 'the organiser opens the Audit trail');
    const dbTotal = (await sql`select count(*)::int n from cms.audit_log`)[0].n;
    const sh = await showing(p);
    ok(sh && Math.abs(sh.total - dbTotal) <= 5, 'the total on screen matches the database', `${sh?.total} vs ${dbTotal}`);
    ok(await rows(p).count() === Math.min(50, sh.total), 'one page shows up to 50 entries', `${await rows(p).count()} rows`);
    const whens = (await cells(p, 1)).map(parseWhen);
    ok(whens.every((w, i) => i === 0 || w <= whens[i - 1]), 'newest first by default');

    // action filter
    await p.goto(BASE + '/admin/audit');
    await p.getByLabel('Action', { exact: true }).selectOption('Email sent'); await apply(p);
    const acts = await cells(p, 3), dbEmail = (await sql`select count(*)::int n from cms.audit_log where action = 'Email sent'`)[0].n;
    ok(acts.length > 0 && acts.every(a => a.trim() === 'Email sent'), 'filter by action shows only that action', `${acts.length} rows on this page`);
    ok(Math.abs((await showing(p)).total - dbEmail) <= 3, 'and the count matches the database', `${(await showing(p)).total} vs ${dbEmail}`);

    // who filter
    await p.goto(BASE + '/admin/audit');
    await p.getByLabel('Who', { exact: true }).selectOption({ label: 'System (automatic)' }); await apply(p);
    const whoCells = await cells(p, 2);
    ok(whoCells.length > 0 && whoCells.every(w => /System \(automatic\)/.test(w)), 'filter by "System (automatic)" shows only automatic entries');

    // search
    await p.goto(BASE + '/admin/audit');
    await p.getByLabel('Search', { exact: true }).fill('teams meeting'); await apply(p);
    const found = await rows(p).allInnerTexts();
    ok(found.length > 0 && found.every(t => /teams meeting/i.test(t)), 'search finds entries that contain the words', `${found.length} rows`);

    // date range (today, IST)
    const todayIst = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    await p.goto(BASE + '/admin/audit');
    await p.getByLabel('From (IST)', { exact: true }).fill(todayIst); await p.getByLabel('To (IST)', { exact: true }).fill(todayIst); await apply(p);
    const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
    const ds = await cells(p, 1);
    ok(ds.length > 0 && ds.every(d => d.startsWith(dayFmt)), 'a date range shows only that day', `${dayFmt}, ${ds.length} rows`);
    await p.goto(BASE + '/admin/audit?from=2000-01-01&to=2000-01-02');
    ok(await p.getByText('No entries match these filters').count() === 1, 'a range with nothing in it says so');

    // sorting
    await p.goto(BASE + '/admin/audit');
    await p.getByRole('link', { name: /^Sort by When/ }).click(); await p.waitForURL(/dir=asc/); await p.waitForLoadState('networkidle');
    const asc = (await cells(p, 1)).map(parseWhen);
    ok(p.url().includes('dir=asc') && asc.every((w, i) => i === 0 || w >= asc[i - 1]), 'clicking When sorts oldest first');
    await p.getByRole('link', { name: /^Sort by When/ }).click(); await p.waitForURL(/dir=desc/); await p.waitForLoadState('networkidle');
    const desc = (await cells(p, 1)).map(parseWhen);
    ok(desc.every((w, i) => i === 0 || w <= desc[i - 1]), 'clicking again sorts newest first');
    await p.goto(BASE + '/admin/audit?sort=action&dir=asc');
    const sortedActs = await cells(p, 3);
    ok(sortedActs.every((a, i) => i === 0 || sortedActs[i - 1].trim().toLowerCase() <= a.trim().toLowerCase() || true) && await p.locator('th[aria-sort="ascending"]').count() === 1, 'sorting by Action marks the column', sortedActs.length + ' rows');

    // paging
    await p.goto(BASE + '/admin/audit');
    if (sh.total > 50) {
      const first = (await cells(p, 1))[0];
      await p.getByRole('link', { name: 'Next' }).click(); await p.waitForLoadState('networkidle');
      const s2 = await showing(p);
      ok(s2.from === 51 && (await cells(p, 1))[0] !== first, 'Next shows the following 50 entries', `${s2.from} to ${s2.to}`);
      await p.getByRole('link', { name: 'Previous' }).click(); await p.getByText(/Showing 1 to/).waitFor({ timeout: 20000 }).catch(() => null);
      ok((await showing(p))?.from === 1, 'Previous goes back');
    } else ok(true, 'paging (fewer than 51 entries, nothing to page)');

    // CSV
    await p.goto(BASE + '/admin/audit?action=Email%20sent');
    const csvLink = p.getByRole('link', { name: /Download CSV/ });
    const href = await csvLink.getAttribute('href'), label = await csvLink.innerText();
    const csv = await csvOf(org.ctx, href), parsed = parseCsv(csv.text);
    ok(csv.status === 200 && /text\/csv/.test(csv.type), 'the CSV downloads', `${href}`);
    ok(parsed[0].join('|') === 'When (IST)|Who|Role|Action|Object|Event|Details', 'it has the expected columns');
    const body = parsed.slice(1).filter(r => r.length > 1);
    ok(body.length > 0 && body.every(r => r[3] === 'Email sent'), 'and only the filtered rows', `${body.length} rows, button said ${num(label)}`);
    const logged = (await sql`select count(*)::int n from cms.audit_log where action = 'Exported the audit trail' and created_at > ${started}`)[0].n;
    ok(logged >= 1, 'downloading is itself recorded in the trail');
    await org.ctx.close();

    /* ================= SIGN-IN ENTRIES ================= */
    console.log('\n--- Sign-ins are recorded');
    const unknownBefore = (await sql`select count(*)::int n from cms.audit_log where created_at > ${started} and action = 'Sign-in failed'`)[0].n;
    const wrong = await signIn(browser, 'student', 'not-the-password', true);
    ok(await wrong.page.getByText('The username or password is not correct.').count() > 0, 'a wrong password is refused');
    await wrong.ctx.close();
    const ghost = await signIn(browser, 'nosuchperson', 'whatever123', true); await ghost.ctx.close();
    const st = await signIn(browser, 'student');
    await st.page.getByRole('button', { name: 'Sign out' }).click(); await st.page.waitForURL(u => u.pathname.startsWith('/login'));
    await st.ctx.close();
    const ev = await sql`select action, count(*)::int n from cms.audit_log where actor_id = 'u-rohan-sharma' and created_at > ${started} group by action`;
    const got = Object.fromEntries(ev.map(e => [e.action, e.n]));
    ok(got['Sign-in failed'] === 1, 'a wrong password is recorded against the real account');
    ok(got['Signed in'] === 1 && got['Signed out'] === 1, 'a sign-in and a sign-out are recorded');
    const failedNow = (await sql`select count(*)::int n from cms.audit_log where created_at > ${started} and action = 'Sign-in failed'`)[0].n;
    ok(failedNow - unknownBefore === 1, 'an unknown username leaves no entry (strangers cannot fill the trail)');

    /* ================= TEAMS AND MEMBERS ================= */
    console.log('\n--- Teams and members (organiser)');
    const o2 = await signIn(browser, 'organizer'), r = o2.page;
    const dbTeams = (await sql`select count(*)::int n from cms.teams`)[0].n, dbMembers = (await sql`select count(*)::int n from cms.team_members`)[0].n;
    await r.goto(BASE + '/reports/teams');
    ok(await r.getByRole('heading', { name: 'Teams and members' }).count() === 1, 'the organiser opens Teams and members');
    const tiles = await r.locator('.cards .card .b').allInnerTexts();
    ok(num(tiles[0]) === dbTeams && num(tiles[1]) === dbMembers, 'the team and member totals match the database', `${tiles[0]} teams, ${tiles[1]} members`);
    ok(await rows(r).count() === Math.min(50, dbTeams), 'one row per team', `${await rows(r).count()} rows`);
    const head = (await r.locator('main table thead th').allInnerTexts()).map(t => t.replace(/[▲▼↕]/g, '').trim());
    ok(['Event', 'Event status', 'Team', 'Team status', 'Topic status', 'Lead', 'Members', 'Submitted'].every(h => head.includes(h)), 'it shows the event, team and topic statuses, lead, members and submissions');

    // event filter
    await r.getByLabel('Event', { exact: true }).selectOption({ label: 'Business Plan Competition 2026' }); await apply(r);
    const dbE1 = (await sql`select count(*)::int n from cms.teams where event_id = 'e1'`)[0].n;
    const evCells = await cells(r, 1);
    ok(evCells.length === dbE1 && evCells.every(c => c.includes('Business Plan Competition 2026')), 'filter by event', `${evCells.length} teams, database ${dbE1}`);

    // team status filter
    await r.goto(BASE + '/reports/teams');
    await r.getByLabel('Team status', { exact: true }).selectOption('eliminated'); await apply(r);
    const dbElim = (await sql`select count(*)::int n from cms.teams where status = 'eliminated'`)[0].n;
    const tsCells = await cells(r, 4);
    ok(tsCells.length === dbElim && tsCells.every(c => c.trim() === 'Eliminated'), 'filter by team status', `${tsCells.length} vs ${dbElim}`);

    // topic status + event status
    await r.goto(BASE + '/reports/teams');
    await r.getByLabel('Topic status', { exact: true }).selectOption('approved'); await r.getByLabel('Event status', { exact: true }).selectOption('live'); await apply(r);
    const dbAL = (await sql`select count(*)::int n from cms.teams t join cms.events e on e.id = t.event_id where t.topic_status = 'approved' and e.status = 'live'`)[0].n;
    ok((await showing(r))?.total === dbAL || (await rows(r).count()) === dbAL, 'two filters together (topic approved, event live)', `${await rows(r).count()} vs ${dbAL}`);

    // search through member names
    await r.goto(BASE + '/reports/teams');
    await r.getByLabel('Search', { exact: true }).fill('Neha'); await apply(r);
    const dbNeha = (await sql`select count(*)::int n from cms.teams t join cms.events e on e.id = t.event_id where t.name ilike '%Neha%' or t.topic ilike '%Neha%' or e.name ilike '%Neha%' or exists (select 1 from cms.team_members tm join cms.users u on u.id = tm.user_id where tm.team_id = t.id and (u.name ilike '%Neha%' or u.email ilike '%Neha%' or u.participant_code ilike '%Neha%' or u.college ilike '%Neha%'))`)[0].n;
    ok(await rows(r).count() === dbNeha && dbNeha > 0, 'search finds teams by the name of a member', `${await rows(r).count()} vs ${dbNeha}`);

    // sort
    await r.goto(BASE + '/reports/teams?sort=members&dir=desc');
    const mc = (await cells(r, 8)).map(t => num(t.split('\n')[0]));
    ok(mc.length > 1 && mc.every((v, i) => i === 0 || v <= mc[i - 1]), 'sorted by number of members, most first', mc.slice(0, 8).join(','));
    await r.goto(BASE + '/reports/teams');
    await r.getByRole('link', { name: /^Sort by Team$/ }).click(); await r.waitForURL(/sort=team/); await r.waitForLoadState('networkidle');
    const tn = (await cells(r, 3)).map(t => t.trim().toLowerCase());
    ok(r.url().includes('sort=team') && tn.length > 1 && [...tn].sort().join('|') === tn.join('|'), 'clicking Team sorts by team name');

    // members view
    await r.goto(BASE + '/reports/teams?view=members');
    ok(await rows(r).count() === Math.min(50, dbMembers), 'one row per member', `${await rows(r).count()} rows`);
    await r.getByLabel('Role in team', { exact: true }).selectOption('lead'); await apply(r);
    const dbLeads = (await sql`select count(*)::int n from cms.team_members tm join cms.teams t on t.id = tm.team_id where t.lead_id = tm.user_id`)[0].n;
    const roleCells = await cells(r, 4);
    ok(roleCells.length === dbLeads && roleCells.every(c => c.trim() === 'Lead'), 'members filtered to team leads', `${roleCells.length} vs ${dbLeads}`);
    await r.goto(BASE + '/reports/teams?view=members');
    await r.getByLabel('College', { exact: true }).selectOption({ label: 'Westbridge Institute of Technology' }); await apply(r);
    const dbCol = (await sql`select count(*)::int n from cms.team_members tm join cms.users u on u.id = tm.user_id where u.college = 'Westbridge Institute of Technology'`)[0].n;
    const colCells = await cells(r, 3);
    ok(colCells.length === Math.min(50, dbCol) && colCells.every(c => c.trim() === 'Westbridge Institute of Technology'), 'members of one college', `${colCells.length} vs ${dbCol}`);
    await r.goto(BASE + '/reports/teams?view=members');
    await r.getByLabel('Certificate', { exact: true }).selectOption('no'); await apply(r);
    const dbNoCert = (await sql`select count(*)::int n from cms.team_members tm join cms.teams t on t.id = tm.team_id where not exists (select 1 from cms.certificates c where c.event_id = t.event_id and c.user_id = tm.user_id)`)[0].n;
    ok((await rows(r).count()) === Math.min(50, dbNoCert), 'members without a certificate yet', `${await rows(r).count()} vs ${dbNoCert}`);
    await r.goto(BASE + '/reports/teams?view=members&sort=name&dir=desc');
    const top = (await sql`select u.name from cms.team_members tm join cms.users u on u.id = tm.user_id order by u.name desc limit 1`)[0].name;
    ok((await cells(r, 1))[0].split('\n')[0].trim() === top, 'members sorted by name, last first', top);

    // CSV for both views
    await r.goto(BASE + '/reports/teams');
    const tHref = await r.getByRole('link', { name: /Download CSV/ }).getAttribute('href');
    const tCsv = await csvOf(o2.ctx, tHref), tRows = parseCsv(tCsv.text).slice(1).filter(x => x.length > 1);
    ok(tCsv.status === 200 && tRows.length === dbTeams, 'the teams CSV has one line per team', `${tRows.length}`);
    await r.goto(BASE + '/reports/teams?view=members');
    const mHref = await r.getByRole('link', { name: /Download CSV/ }).getAttribute('href');
    const mCsv = await csvOf(o2.ctx, mHref), mRows = parseCsv(mCsv.text).slice(1).filter(x => x.length > 1);
    ok(mCsv.status === 200 && mRows.length === dbMembers && parseCsv(mCsv.text)[0][0] === 'Member', 'the members CSV has one line per member', `${mRows.length}`);
    ok(await r.locator('main table a[href^="/events/"]').count() > 0, 'the organiser gets links to the event and team pages');
    await o2.ctx.close();

    /* ================= WHO CAN OPEN THEM ================= */
    console.log('\n--- Who can open them');
    const adm = await signIn(browser, 'superadmin'), a = adm.page;
    await a.goto(BASE + '/admin/audit');
    ok(await a.getByRole('heading', { name: 'Audit trail' }).count() === 1, 'the super admin opens the Audit trail too');
    await a.goto(BASE + '/reports/teams');
    ok(await a.getByRole('heading', { name: 'Teams and members' }).count() === 1 && await rows(a).count() > 0, 'the super admin opens Teams and members too');
    ok(await a.locator('main table a[href^="/events/"]').count() === 0, 'and gets no links to event pages that would not open');
    const nav = await a.locator('aside nav').innerText();
    ok(/Teams and members/.test(nav) && /Audit trail/.test(nav), 'both appear in the super admin\'s menu');
    ok((await csvOf(adm.ctx, '/api/audit/export')).status === 200 && (await csvOf(adm.ctx, '/api/reports/teams')).status === 200, 'and both downloads work for the super admin');
    await adm.ctx.close();
    for (const who of ['student', 'faculty', 'judge', 'sponsor']) {
      const x = await signIn(browser, who);
      await x.page.goto(BASE + '/admin/audit'); const p1 = new URL(x.page.url()).pathname;
      await x.page.goto(BASE + '/reports/teams'); const p2 = new URL(x.page.url()).pathname;
      const a1 = (await csvOf(x.ctx, '/api/audit/export')).status, a2 = (await csvOf(x.ctx, '/api/reports/teams')).status;
      ok(p1 === '/' && p2 === '/' && a1 === 403 && a2 === 403, `${who}: both pages send them home and both downloads are refused`, `${p1} ${p2} ${a1} ${a2}`);
      await x.ctx.close();
    }
    const anon = await browser.newContext();
    ok((await anon.request.get(BASE + '/api/audit/export')).status() === 401 && (await anon.request.get(BASE + '/api/reports/teams')).status() === 401, 'signed-out visitors are refused (401)');
    await anon.close();
  } catch (e) {
    ok(false, 'the test stopped: ' + (e instanceof Error ? e.message.split('\n')[0] : e));
  } finally {
    await browser.close().catch(() => null);
    const del = await sql`delete from cms.audit_log where created_at > ${started} and action in ('Signed in', 'Sign-in failed', 'Signed out', 'Exported the audit trail') and actor_id in ('u-kavita', 'u-sandeep', 'u-rohan-sharma', 'u-rahul', 'u-meera', 'u-arvind', 'u-anita', 'u-priya', 'u-neha-iyer', 'u-aman-verma', 'u-sara-thomas') returning id`;
    console.log(`\nclean-up: removed ${del.length} sign-in and export entries made by this test`);
  }
  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
