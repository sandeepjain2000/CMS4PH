/* Tests the session reminder logic against the database, with a fake clock:   npm run test:reminders
   It creates a test event, a judge, two students, two teams and some slots in the year 2031 (so no real session is touched),
   calls sendSessionReminders(now, offsets) with chosen "now" values and counts the inbox notices and the email attempts.
   The test people have addresses ending in .invalid, which the mailer never sends to, so nobody receives anything.
   Everything it made is removed at the end. The reminder times setting is not touched. */
import { config } from 'dotenv';
import { neon } from '@neondatabase/serverless';
config({ path: '.env.local' });

const sql = neon((process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL)!);
const stamp = Date.now().toString(36);
const EV = `ev-rt-${stamp}`, ST = `st-rt-${stamp}`, J = `u-rt-j-${stamp}`, S1 = `u-rt-a-${stamp}`, S2 = `u-rt-b-${stamp}`, TA = `t-rt-a-${stamp}`, TB = `t-rt-b-${stamp}`;
const HOUR = 3600_000, MIN = 60_000;
// A random day in 2031, so two runs at the same time (or a real session) never share the hours around a slot
const T0 = new Date('2031-01-01T10:00:00Z').getTime() + Math.floor(Math.random() * 330) * 24 * HOUR;
let failures = 0;
const ok = (c: boolean, m: string, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? `  [${x}]` : '')); if (!c) failures++; return c; };
const slot = (id: string, startMs: number, team: string | null) => sql`insert into cms.session_slots (id, stage_id, starts_at, ends_at, judge_id, team_id) values (${id}, ${ST}, ${new Date(startMs)}, ${new Date(startMs + 30 * MIN)}, ${J}, ${team})`;
const notices = async (user: string) => (await sql`select count(*)::int n from cms.notifications where user_id = ${user} and event_id = ${EV}`)[0].n as number;
const logRows = async (id: string) => (await sql`select offset_minutes, audience from cms.session_reminder_log where slot_id = ${id} order by audience, offset_minutes`) as { offset_minutes: number; audience: string }[];
const subjects = async () => (await sql`select object from cms.audit_log where event_id = ${EV} and action in ('Email sent', 'Email not sent') order by created_at`).map(r => r.object as string);

async function main() {
  const { sendSessionReminders } = await import('../src/lib/notify');
  const R = await import('../src/lib/reminders');
  const OFFS = [30, 240, 1440];
  const run = (now: number, offs = OFFS) => sendSessionReminders(new Date(now), offs);

  /* ---- the form rules (no database) ---- */
  console.log('\n--- Rules for the reminder times ---');
  const rows = (...r: [string, string][]) => R.offsetsFromRows(r.map(([value, unit]) => ({ value, unit })));
  const good = rows(['1', 'days'], ['4', 'hours'], ['30', 'minutes'], ['', 'hours'], ['', 'hours']);
  ok('offsets' in good && good.offsets.join() === '30,240,1440', '1 day, 4 hours and 30 minutes become 30, 240, 1440 (smallest first)');
  ok('error' in rows(['60', 'minutes'], ['1', 'hours']), 'the same time twice is refused');
  ok('error' in rows(['4', 'minutes']), 'less than 5 minutes is refused');
  ok('error' in rows(['15', 'days']), 'more than 14 days is refused');
  ok('error' in rows(['abc', 'hours']) && 'error' in rows(['0', 'hours']) && 'error' in rows(['1.5', 'hours']), 'text, zero and decimals are refused');
  ok('error' in rows(['1', 'weeks']), 'an unknown unit is refused');
  ok('offsets' in rows(['', 'hours']) && (rows(['', 'hours']) as { offsets: number[] }).offsets.length === 0, 'all rows empty means reminders off');
  const six = R.parseOffsets('30,240,1440,60,120,180,300');
  ok(six.length === 5 && six.join() === '30,60,120,180,240', 'a stored list is capped at 5 and sorted', six.join());
  ok(R.labelOffset(30) === '30 minutes' && R.labelOffset(240) === '4 hours' && R.labelOffset(1440) === '1 day' && R.labelOffset(90) === '1 hour 30 minutes', 'times read naturally');

  /* ---- set up the test data ---- */
  await sql`insert into cms.events (id, name, status, starts_on, ends_on) values (${EV}, ${'Reminder Test ' + stamp}, 'live', '2031-03-01', '2031-03-10')`;
  await sql`insert into cms.stages (id, event_id, seq, name, opens_at, deadline_at) values (${ST}, ${EV}, 1, 'Final', '2031-02-01T00:00:00Z', '2031-02-02T00:00:00Z')`;
  await sql`insert into cms.users (id, name, email, role) values (${J}, 'RT Judge', ${`rt.judge.${stamp}@example.invalid`}, 'judge'), (${S1}, 'RT Student A', ${`rt.a.${stamp}@example.invalid`}, 'participant'), (${S2}, 'RT Student B', ${`rt.b.${stamp}@example.invalid`}, 'participant')`;
  await sql`insert into cms.teams (id, event_id, name, lead_id) values (${TA}, ${EV}, ${'Team A ' + stamp}, ${S1}), (${TB}, ${EV}, ${'Team B ' + stamp}, ${S2})`;
  await sql`insert into cms.team_members (team_id, user_id) values (${TA}, ${S1}), (${TA}, ${S2}), (${TB}, ${S2})`;
  const SA = `sl-rt-a-${stamp}`, SB = `sl-rt-b-${stamp}`, SC = `sl-rt-c-${stamp}`, SD = `sl-rt-d-${stamp}`, SE = `sl-rt-e-${stamp}`;
  const TS = { A: T0, B: T0 + 24 * HOUR, C: T0 + 48 * HOUR, D: T0 + 72 * HOUR, E: T0 + 96 * HOUR };
  await slot(SA, TS.A, TA); await slot(SB, TS.B, null); await slot(SC, TS.C, TA); await slot(SD, TS.D, TA); await slot(SE, TS.E, null);

  /* ---- a booked slot with a team ---- */
  console.log('\n--- Slot with a judge and a team ---');
  let r = await run(TS.A - 25 * HOUR);
  ok(r.reminded === 0 && (await notices(J)) === 0, 'more than a day before: nothing is sent');
  r = await run(TS.A - 23.5 * HOUR);
  ok(r.reminded === 2 && (await notices(J)) === 1 && (await notices(S1)) === 1 && (await notices(S2)) === 1, '1 day before: the judge and the team are reminded', `reminded ${r.reminded}`);
  r = await run(TS.A - 23.5 * HOUR);
  ok(r.reminded === 0 && (await notices(J)) === 1, 'running again at the same time sends nothing (once per reminder)', `reminded ${r.reminded}, J ${await notices(J)}`);
  r = await run(TS.A - 3.9 * HOUR);
  ok(r.reminded === 2 && (await notices(J)) === 2 && (await notices(S1)) === 2, '4 hours before: a second reminder goes to both', `reminded ${r.reminded}, J ${await notices(J)}, S1 ${await notices(S1)}`);
  r = await run(TS.A - 29 * MIN);
  ok(r.reminded === 2 && (await notices(J)) === 3 && (await notices(S1)) === 3, '30 minutes before: a third reminder goes to both', `reminded ${r.reminded}, J ${await notices(J)}, S1 ${await notices(S1)}`);
  const logA = await logRows(SA);
  ok(logA.length === 6, 'the log has 3 reminders for the judge and 3 for the team', String(logA.length));
  r = await run(TS.A + MIN, [30]);
  ok(r.reminded === 0 && (await notices(J)) === 3, 'after the session has started nothing is sent', `reminded ${r.reminded}, J ${await notices(J)}`);
  const subj = await subjects();
  ok(subj.some(x => x.includes('in 1 day')) && subj.some(x => x.includes('in 4 hours')) && subj.some(x => x.includes('in 30 minutes')), 'the subjects say how long is left', subj.slice(0, 3).join(' | '));

  /* ---- booked by a judge, no team yet ---- */
  console.log('\n--- Slot booked by a judge, no team yet ---');
  const s1Before = await notices(S1), jBefore = await notices(J);
  r = await run(TS.B - 23.5 * HOUR);
  ok(r.reminded === 1 && (await notices(J)) === jBefore + 1 && (await notices(S1)) === s1Before, 'only the judge is reminded');

  /* ---- booked late ---- */
  console.log('\n--- Slot booked late ---');
  const jc = await notices(J);
  r = await run(TS.C - 2 * HOUR);
  ok(r.reminded === 0 && (await notices(J)) === jc, '2 hours before, the "1 day" and "4 hours" reminders are not sent late');
  const logC = await logRows(SC);
  ok(logC.length === 4, 'but they are logged, so they never arrive later', String(logC.length));
  r = await run(TS.C - 2 * HOUR + 1 * MIN);
  ok(r.reminded === 0, 'and are not sent on the next run either');
  r = await run(TS.C - 29 * MIN);
  ok(r.reminded === 2, 'the 30-minute reminder is still sent on time');

  /* ---- team swapped ---- */
  console.log('\n--- Team changed on the slot ---');
  r = await run(TS.D - 23.5 * HOUR);
  ok(r.reminded === 2, 'team A and the judge are reminded', `reminded ${r.reminded}`);
  await sql`update cms.session_slots set team_id = ${TB} where id = ${SD}`;
  const jd = await notices(J), s1d = await notices(S1), s2d = await notices(S2);
  r = await run(TS.D - 23.5 * HOUR + 2 * MIN);
  ok(r.reminded === 1 && (await notices(J)) === jd && (await notices(S2)) === s2d + 1 && (await notices(S1)) === s1d, 'the new team is reminded, the judge is not mailed again, the old team is not');

  /* ---- switches ---- */
  console.log('\n--- Switches ---');
  r = await run(TS.E - 23.5 * HOUR, []);
  ok(r.reminded === 0 && 'off' in r, 'an empty list of times switches reminders off');
  await sql`update cms.events set status = 'draft' where id = ${EV}`;
  r = await run(TS.E - 23.5 * HOUR);
  ok(r.reminded === 0, 'a draft event sends nothing');
  await sql`update cms.events set status = 'live', archived_at = now() where id = ${EV}`;
  r = await run(TS.E - 23.5 * HOUR);
  ok(r.reminded === 0, 'an archived event sends nothing');
  await sql`update cms.events set archived_at = null where id = ${EV}`;
  await sql`update cms.stages set deleted_at = now() where id = ${ST}`;
  r = await run(TS.E - 23.5 * HOUR);
  ok(r.reminded === 0, 'a deleted stage sends nothing');
  await sql`update cms.stages set deleted_at = null where id = ${ST}`;
  r = await run(TS.E - 23.5 * HOUR);
  ok(r.reminded === 1, 'a live event with an active stage sends the reminder', `reminded ${r.reminded}`);
  await sql`update cms.events set status = 'participation_closed' where id = ${EV}`;
  r = await run(TS.E - 3.9 * HOUR);
  ok(r.reminded === 1, 'an event closed for participants still sends reminders');
}

main().catch(e => { console.log('FAIL unexpected error: ' + (e?.stack || e)); failures++; }).finally(async () => {
  try {
    await sql`delete from cms.notifications where event_id = ${EV}`;
    await sql`delete from cms.audit_log where event_id = ${EV}`;
    await sql`delete from cms.events where id = ${EV}`;
    await sql`delete from cms.users where id in (${J}, ${S1}, ${S2})`;
    const [left] = await sql`select (select count(*)::int from cms.events where id = ${EV}) + (select count(*)::int from cms.users where id in (${J}, ${S1}, ${S2})) + (select count(*)::int from cms.session_slots where id like ${'sl-rt-%-' + stamp}) as n`;
    console.log(left.n === 0 ? 'clean-up: test data removed' : `clean-up problem: ${left.n} rows left`);
  } catch (e) { console.log('clean-up problem: ' + (e as Error).message); }
  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
});
