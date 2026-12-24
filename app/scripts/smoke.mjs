// End-to-end check against a running server (BASE, default http://localhost:3123), using the
// no-JavaScript form posts. It changes demo passwords while testing and restores them at the end.
const BASE = process.env.BASE || 'http://localhost:3123';
const TAG = '[smoke] ' + Date.now();
let failures = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };

// Hidden inputs of the first <form> whose HTML contains every needle
function formFields(html, needles) {
  const f = (html.match(/<form[\s\S]*?<\/form>/g) || []).find(x => [].concat(needles).every(n => x.includes(n)));
  if (!f) return null;
  const out = {};
  for (const m of f.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const name = (m[0].match(/name="([^"]*)"/) || [])[1], value = (m[0].match(/value="([^"]*)"/) || [])[1] ?? '';
    if (name) out[name.replace(/&amp;/g, '&')] = value.replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  }
  return out;
}
const cookieOf = res => ((res.headers.get('set-cookie') || '').match(/cms_session=[^;]*/) || [''])[0];
async function post(path, fields, cookie) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  // Send Origin like a browser does, so Next.js's cross-site check runs as in real use
  return fetch(BASE + path, { method: 'POST', body: fd, redirect: 'manual', headers: { origin: new URL(BASE).origin, ...(cookie ? { cookie } : {}) } });
}
const get = (path, cookie) => fetch(BASE + path, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const html = async (path, cookie) => (await get(path, cookie)).text();
const allowed = async (path, cookie) => (await get(path, cookie)).status === 200;

async function login(username, password = username + '123') {
  const lp = await html('/login'), m = /what is (\d+) \+ (\d+)\?/.exec(lp), h = formFields(lp, 'name="password"');
  const res = await post('/login', { ...h, username, password, captchaAnswer: m ? String(+m[1] + +m[2]) : '' });
  return { cookie: cookieOf(res), status: res.status, location: res.headers.get('location'), body: res.status === 200 ? await res.text() : '' };
}

const main = async () => {
  /* ---------- sign-in ---------- */
  ok((await get('/forum')).status >= 300, 'Signed-out visit to /forum is redirected');
  const health = await (await get('/api/health')).json();
  ok(health.ok && health.cmsTables >= 7, `Health check reaches the database (${health.cmsTables} cms tables)`);
  const loginPage = await html('/login');
  ok(loginPage.includes('Demo accounts and passwords') && loginPage.includes('organizer123') && loginPage.includes('student4123'), 'Sign-in page lists the demo accounts and passwords');

  const wrong = await login('organizer', 'wrongpass1');
  ok(!wrong.cookie && wrong.body.includes('The username or password is not correct.'), 'Wrong password is refused');
  const nobody = await login('nobody', 'whatever123');
  ok(!nobody.cookie && nobody.body.includes('The username or password is not correct.'), 'Unknown username gets the same message');
  const empty = await login('', '');
  ok(!empty.cookie && empty.body.includes('Enter your password.'), 'Empty password shows a field error');

  const A = {};
  for (const n of ['organizer', 'superadmin', 'student', 'student2', 'student3', 'student4', 'faculty', 'faculty2', 'judge', 'judge2', 'sponsor']) A[n] = await login(n);
  ok(Object.values(A).every(x => x.cookie && x.location?.endsWith('/')), 'All 11 demo accounts sign in with username + 123');
  ok((await login('Organiser', 'organizer123')).cookie !== '', 'The spelling "organiser" also works');

  /* ---------- permissions ---------- */
  const c = Object.fromEntries(Object.entries(A).map(([k, v]) => [k, v.cookie]));
  ok(await allowed('/admin/users', c.organizer) && await allowed('/admin/settings', c.organizer) && await allowed('/forum', c.organizer), 'Organiser has users, settings and forum');
  ok(await allowed('/admin/users', c.superadmin) && await allowed('/admin/settings', c.superadmin), 'Super admin has users and settings');
  ok(!(await allowed('/forum', c.superadmin)), 'Super admin has no forum');
  for (const n of ['student', 'faculty', 'judge', 'sponsor']) ok(!(await allowed('/admin/users', c[n])) && !(await allowed('/admin/settings', c[n])), `${n} cannot open users or settings`);
  for (const n of ['judge', 'judge2', 'sponsor']) ok(!(await allowed('/forum', c[n])) && !(await html('/', c[n])).includes('href="/forum"'), `${n} has no forum`);
  ok(await allowed('/forum', c.student) && await allowed('/forum', c.faculty2), 'Students and faculty have the forum');
  const orgHome = await html('/', c.organizer);
  ok(orgHome.includes('href="/admin/users"') && orgHome.includes('href="/admin/settings"'), 'Organiser menu shows the System section');

  /* ---------- forum flow (unchanged rules) ---------- */
  const sList = await html('/forum', c.student);
  ok(sList.includes('Can a team include students from two colleges?') && !sList.includes('Is there a certificate for all participants?'), "Student sees published questions, not another student's pending one");
  const qh = formFields(await html('/forum/new', c.student), 'name="title"');
  const created = await post('/forum/new', { ...qh, ev: 'e1', title: TAG + ' question', body: 'Is this a smoke test question that waits for approval?' }, c.student);
  const qid = ((created.headers.get('location') || '').match(/\/forum\/(q-[\w-]+)/) || [])[1];
  ok(created.status === 303 && !!qid, 'Student question is created and held');
  ok((await get('/forum/' + qid, c.faculty)).status === 404, 'Faculty cannot see it while pending');
  const review = await html('/forum?tab=review', c.organizer);
  await post('/forum?tab=review', formFields(review, `value="${qid}"`), c.organizer);
  ok((await get('/forum/' + qid, c.faculty)).status === 200, 'Organiser approves it and faculty can see it');

  /* ---------- users: reset, disable, change password ---------- */
  const users = await html('/admin/users', c.organizer);
  const reset = await post('/admin/users', { ...formFields(users, ['value="u-sara-thomas"', 'name="password"']), password: 'Smoke1234x' }, c.organizer);
  ok((await reset.text()).includes('Smoke1234x'), 'Organiser resets student4 to a typed password and sees it once');
  ok((await get('/', c.student4)).status >= 300, "student4's old session is signed out after the reset");
  ok(!(await login('student4')).cookie, 'Old password no longer works');
  const s4 = await login('student4', 'Smoke1234x');
  ok(!!s4.cookie, 'New password works');

  const sa = await html('/admin/users', c.superadmin);
  const gen = await (await post('/admin/users', { ...formFields(sa, ['value="u-aman-verma"', 'name="password"']), password: '' }, c.superadmin)).text();
  const genPw = (gen.match(/New password: <code[^>]*>([^<]+)<\/code>/) || [])[1];
  ok(!!genPw && !!(await login('student3', genPw)).cookie, 'Super admin generates a password for student3 and it works');
  const weak = await (await post('/admin/users', { ...formFields(sa, ['value="u-aman-verma"', 'name="password"']), password: 'short' }, c.superadmin)).text();
  ok(weak.includes('Use at least 8 characters.'), 'A weak typed password is refused');

  await post('/admin/users', formFields(users, ['value="u-sara-thomas"', 'name="status"']), c.organizer);
  ok((await login('student4', 'Smoke1234x')).body.includes('This account is disabled'), 'Disabled account cannot sign in');
  ok((await get('/', s4.cookie)).status >= 300, 'Disabling signs the person out');
  const users2 = await html('/admin/users', c.organizer);
  await post('/admin/users', formFields(users2, ['value="u-sara-thomas"', 'name="status"', 'value="active"']), c.organizer);
  const s4b = await login('student4', 'Smoke1234x');
  ok(!!s4b.cookie, 'Enabled again, the account signs in');

  const pwPage = await html('/account/password', s4b.cookie);
  const mismatch = await (await post('/account/password', { ...formFields(pwPage, 'name="current"'), current: 'Smoke1234x', next: 'Smoke5678y', again: 'Smoke0000y' }, s4b.cookie)).text();
  ok(mismatch.includes('The two new passwords do not match.'), 'Change password checks the two entries match');
  const badCur = await (await post('/account/password', { ...formFields(pwPage, 'name="current"'), current: 'nope12345', next: 'Smoke5678y', again: 'Smoke5678y' }, s4b.cookie)).text();
  ok(badCur.includes('Your current password is not correct.'), 'Change password checks the current password');
  const changed = await post('/account/password', { ...formFields(pwPage, 'name="current"'), current: 'Smoke1234x', next: 'Smoke5678y', again: 'Smoke5678y' }, s4b.cookie);
  const s4new = cookieOf(changed);
  ok((await changed.text()).includes('Password changed.') && await allowed('/', s4new), 'Student changes own password and stays signed in');
  ok(!!(await login('student4', 'Smoke5678y')).cookie, 'The changed password works');

  /* ---------- system settings ---------- */
  const st = await html('/admin/settings', c.superadmin);
  await post('/admin/settings', formFields(st, 'value="false"'), c.superadmin);
  ok(!(await html('/login')).includes('organizer123'), 'Super admin hides the demo accounts on the sign-in page');
  await post('/admin/settings', formFields(await html('/admin/settings', c.superadmin), 'value="true"'), c.superadmin);
  ok((await html('/login')).includes('organizer123'), 'And shows them again');

  const st2 = await html('/admin/settings', c.organizer);
  const noTick = await (await post('/admin/settings', formFields(st2, 'name="confirm"'), c.organizer)).text();
  ok(noTick.includes('Tick the box to confirm.'), 'Restore asks for confirmation');
  const restored = await post('/admin/settings', { ...formFields(st2, 'name="confirm"'), confirm: 'yes' }, c.organizer);
  const orgCookie = cookieOf(restored);
  ok((await restored.text()).includes('demo accounts have their listed passwords again'), 'Organiser restores demo passwords');
  ok(await allowed('/admin/settings', orgCookie), 'The organiser stays signed in after restoring');
  ok(!!(await login('student4')).cookie && !!(await login('student3')).cookie, 'student3 and student4 have their listed passwords again');
  ok((await get('/', c.student)).status >= 300, 'Everyone else was signed out by the restore');

  /* ---------- events: who sees what ---------- */
  const E = { org: orgCookie };
  for (const n of ['student', 'student4', 'faculty', 'judge', 'sponsor', 'superadmin']) E[n] = (await login(n)).cookie;
  const orgList = await html('/events', E.org);
  ok(['Business Plan Competition 2026', 'AI for Civic Problems Challenge', 'Green Campus Ideathon', 'Smart Mobility Hackathon', 'Women in Tech Case Study'].every(n => orgList.includes(n)), 'Organiser sees all 5 events, including the draft');
  const stuList = await html('/events', E.student);
  ok(stuList.includes('My events') && stuList.includes('Business Plan Competition 2026') && stuList.includes('Green Campus Ideathon') && !stuList.includes('AI for Civic Problems Challenge') && !stuList.includes('Women in Tech Case Study'), 'Student sees only their events, never a draft');
  ok((await get('/events/e5', E.student)).status === 404 && (await get('/events/e2', E.student)).status === 404, 'Student gets 404 for a draft and for an event they are not in');
  ok((await get('/events/new', E.student)).status >= 300 && (await get('/events/e1/edit', E.student)).status >= 300, 'Student cannot open create or edit');
  ok((await html('/events', E.judge)).includes('Green Campus Ideathon') && !(await html('/events', E.judge)).includes('Smart Mobility Hackathon'), 'Judge sees the events they judge');
  ok((await html('/events/e1', E.faculty)).includes('Presentation deck &amp; supporting files'), 'Faculty sees the stages of their event');
  ok(!(await html('/', E.superadmin)).includes('href="/events"'), 'Super admin has no events menu (no event permission, no event membership)');
  // Counts come from subqueries: check real numbers, not just that the page renders
  const countAfter = (page, name) => Number((page.slice(page.indexOf(name)).match(/class="xs tnum">(\d+)/) || [])[1]);
  ok(countAfter(orgList, 'Business Plan Competition 2026') === 4 && countAfter(orgList, 'Green Campus Ideathon') === 2, 'Events list shows the real number of stages (4 and 2)');
  const pubList = await html('/forum?tab=published', E.org);
  ok(countAfter(pubList, 'Can a team include students from two colleges?') === 3, 'Forum list shows the real reply count (3)');
  const nehaMine = await html('/forum?tab=mine', (await login('student2')).cookie);
  ok(nehaMine.includes('Can a team include students from two colleges?'), "My posts includes a question you only replied to");
  const e1 = await html('/events/e1', E.org);
  ok(e1.includes('Close for participants') && e1.includes('Business plan brief'), 'Organiser event page shows stages and the next lifecycle step');

  /* ---------- events: create, validate ---------- */
  const newEv = await html('/events/new', E.org);
  const evBase = formFields(newEv, 'name="startsOn"');
  const evFields = o => ({ ...evBase, mode: 'team', capacity: '50', teamMin: '2', teamMax: '3', judgesNeeded: '1', selfRegistration: 'on', faculty: 'u-meera', description: 'Smoke test event', ...o });
  const bad1 = await (await post('/events/new', evFields({ name: '', startsOn: '2027-03-01', endsOn: '2027-02-01' }), E.org)).text();
  ok(bad1.includes('Enter an event name') && bad1.includes('The end date must be on or after the start date.'), 'Create event: missing name and end before start are refused');
  const bad2 = await (await post('/events/new', evFields({ name: 'Business Plan Competition 2026', startsOn: '2027-03-01', endsOn: '2027-04-01', teamMin: '4', teamMax: '2' }), E.org)).text();
  ok(bad2.includes('An event with this name already exists.') && bad2.includes('The maximum must be at least the minimum.'), 'Create event: duplicate name and team sizes are checked');
  const evCreated = await post('/events/new', evFields({ name: TAG + ' event', startsOn: '2027-03-01', endsOn: '2027-04-30' }), E.org);
  const evId = ((evCreated.headers.get('location') || '').match(/\/events\/(ev-[\w-]+)/) || [])[1];
  ok(evCreated.status === 303 && !!evId, 'Create event: a valid event is created as a draft');
  ok((await get('/events/' + evId, E.faculty)).status === 404, 'Draft event is hidden from its faculty');
  ok((await post('/events/new', evFields({ name: TAG + ' by student', startsOn: '2027-03-01', endsOn: '2027-04-30' }), E.student)).status >= 500, 'A student replaying the create form is refused');

  /* ---------- stages ---------- */
  let evPage = await html('/events/' + evId, E.org);
  const pub0 = await (await post('/events/' + evId, formFields(evPage, 'name="from"'), E.org)).text();
  ok(pub0.includes('Add at least one stage before publishing.'), 'Publishing without stages is refused');
  const stForm = async () => formFields(await html(`/events/${evId}/stages/new`, E.org), 'name="opens"');
  const stage = (o, sf) => ({ ...sf, teamSubmits: 'on', acceptsFiles: 'on', sessions: 'none', ...o });
  let sf = await stForm();
  const s1 = await post(`/events/${evId}/stages/new`, stage({ name: TAG + ' stage A', opens: '2027-03-01T09:00', deadline: '2027-03-10T18:00' }, sf), E.org);
  ok(s1.status === 303, 'Stage 1 is added');
  sf = await stForm();
  const early = await (await post(`/events/${evId}/stages/new`, stage({ name: TAG + ' stage B', opens: '2027-03-05T09:00', deadline: '2027-03-20T18:00' }, sf), E.org)).text();
  ok(early.includes('This stage must open at or after that.'), 'A stage cannot open before the previous deadline');
  const backwards = await (await post(`/events/${evId}/stages/new`, stage({ name: TAG + ' stage B', opens: '2027-03-12T09:00', deadline: '2027-03-11T18:00' }, sf), E.org)).text();
  ok(backwards.includes('The deadline must be after the opening time.'), 'A deadline before the opening time is refused');
  const nothing = await (await post(`/events/${evId}/stages/new`, { ...sf, name: TAG + ' stage B', teamSubmits: 'on', sessions: 'none', opens: '2027-03-12T09:00', deadline: '2027-03-20T18:00' }, E.org)).text();
  ok(nothing.includes('Choose at least one thing teams can submit.'), 'A submission stage must accept something');
  ok((await post(`/events/${evId}/stages/new`, stage({ name: TAG + ' stage B', opens: '2027-03-12T09:00', deadline: '2027-03-20T18:00' }, sf), E.org)).status === 303, 'Stage 2 is added');
  evPage = await html('/events/' + evId, E.org);
  // Stages are listed in order, so the first stage link is stage A
  const stageIds = [...new Set([...evPage.matchAll(new RegExp(`/events/${evId}/stages/(st-[\\w-]+)`, 'g'))].map(m => m[1]))];
  const idA = stageIds[0];
  const editA = formFields(await html(`/events/${evId}/stages/${idA}`, E.org), 'name="opens"');
  const overlap = await (await post(`/events/${evId}/stages/${idA}`, stage({ name: TAG + ' stage A', opens: '2027-03-01T09:00', deadline: '2027-03-15T18:00' }, editA), E.org)).text();
  ok(!!idA && overlap.includes('The deadline must be on or before that.'), 'Editing stage 1 to end after stage 2 opens is refused');

  // Delete stage A: stage B moves up to stage 1
  const del = await post('/events/' + evId, formFields(evPage, `value="${idA}"`), E.org);
  evPage = await html('/events/' + evId, E.org);
  ok(del.status === 303 && !evPage.includes(TAG + ' stage A') && evPage.includes(TAG + ' stage B'), 'Deleting stage 1 removes it');
  const idB = (evPage.match(new RegExp(`/events/${evId}/stages/(st-[\\w-]+)`)) || [])[1];
  ok((await html(`/events/${evId}/stages/${idB}`, E.org)).includes('Edit stage 1'), 'The remaining stage moved up to number 1');

  /* ---------- lifecycle ---------- */
  const pub = await post('/events/' + evId, formFields(evPage, 'name="from"'), E.org);
  ok(pub.status === 303 && (await html('/events/' + evId, E.org)).includes('Close for participants'), 'Publishing moves the event to Live');
  ok((await html('/events', E.faculty)).includes(TAG + ' event'), 'Once live, the event appears in its faculty guide\'s My events');
  ok((await get('/events/' + evId, E.student4)).status === 404, 'A student who is not in the event still cannot see it');
  const stale = await (await post('/events/' + evId, formFields(evPage, 'name="from"'), E.org)).text();
  ok(stale.includes('The event is already live'), 'A stale second Publish is refused');

  evPage = await html('/events/' + evId, E.org);
  const close1 = formFields(evPage, 'name="from"');
  ok((await (await post('/events/' + evId, close1, E.org)).text()).includes('Tick the box to confirm.'), 'Closing needs the confirmation tick');
  ok((await post('/events/' + evId, { ...close1, confirm: 'yes', note: TAG + ' closing note' }, E.org)).status === 303, 'Close for participants');
  evPage = await html('/events/' + evId, E.org);
  ok(evPage.includes(TAG + ' closing note') && evPage.includes('Close for judges and organiser'), 'History keeps the note; next step is closing for judges');
  ok((await post('/events/' + evId, { ...formFields(evPage, 'name="from"'), confirm: 'yes' }, E.org)).status === 303, 'Close for judges and organiser');
  ok((await get(`/events/${evId}/edit`, E.org)).status >= 300, 'After evaluation is closed, the edit page is no longer available');
  const late = await (await post('/events/new', evFields({ id: evId, name: TAG + ' event renamed', startsOn: '2027-03-01', endsOn: '2027-04-30' }), E.org)).text();
  ok(late.includes('can no longer change'), 'Saving details after evaluation is closed is refused');
  evPage = await html('/events/' + evId, E.org);
  ok((await post('/events/' + evId, { ...formFields(evPage, 'name="from"'), confirm: 'yes' }, E.org)).status === 303, 'Disclose results');
  evPage = await html('/events/' + evId, E.org);
  ok(evPage.includes('Results are disclosed') && !evPage.includes('name="from"'), 'Disclosed is the last step, with no further action');

  console.log(`\n${failures ? failures + ' FAILED' : 'All checks passed'} · test question ${qid}`);
  process.exit(failures ? 1 : 0);
};
main().catch(e => { console.error(e); process.exit(1); });
