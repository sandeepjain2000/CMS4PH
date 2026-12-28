/* The few emails the system sends, kept deliberately minimal. Most go to the organiser.

   To the event's organiser (and the organiser who made the change, if different):
     1. Event created            2. Stage added
     3. Event status changed: published, closed for participants, closed for judges and organiser, results disclosed
   To everyone who moderates the forum (organisers):
     4. A forum question or reply is waiting for approval
   To the account holder (security):
     5. Password changed by the user, or reset by an administrator
   To participants, judges, faculty and sponsors (see the second half of the file):
     6. Topic approved / needs a change      7. Q&A reply          8. Results disclosed
     9. Session booking opened (judges)      10. Team given a slot (judge digest + team)
     11. Finals started (judges)             12. Session reminder, daily cron (judge + team)

   Call these with after() from next/server, so the email goes out after the page has responded and a slow or
   failed send never blocks or breaks the action. Each send is written to the audit log. */
import { randomUUID } from 'node:crypto';
import { and, eq, gt, inArray, isNotNull, isNull, lt, lte } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import type { EventStatus, Role } from '@/db/schema';
import { ROLE_PERMISSIONS } from '@/lib/permissions';
import { STATUS_LABEL } from '@/lib/events';
import { fmt, fmtDate } from '@/lib/format';
import { layout, sendMail, type Attachment, type MailResult } from '@/lib/mail';
import { getSetting } from '@/lib/settings';
import { getOffsets, GRACE_MINUTES, labelOffset } from '@/lib/reminders';
import { joinPath, joinState, joinUrl } from '@/lib/college-join';
import { collegeStudentsCsv } from '@/lib/college';
import { fillTemplate, getLinkTemplate } from '@/lib/college-mail';

type Person = { id: string; name: string; email: string };

async function people(ids: (string | null | undefined)[]): Promise<Person[]> {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  if (!list.length) return [];
  return db().select({ id: s.users.id, name: s.users.name, email: s.users.email }).from(s.users).where(and(inArray(s.users.id, list), eq(s.users.status, 'active')));
}

// Record the outcome; the audit log is the delivery history
async function record(result: MailResult, subject: string, to: Person[], eventId?: string | null) {
  const who = to.map(p => p.name).join(', ');
  const note = result.ok ? `To ${who}${result.cc.length ? `, CC ${result.cc.join(', ')}` : ''}${result.copiedTo ? ` (QA copy to ${result.copiedTo})` : ''}` : result.skipped ? `Not sent: ${result.error}` : `Failed: ${result.error}`;
  if (!result.ok) console.warn('[mail]', subject, '—', note);
  try {
    await db().insert(s.auditLog).values({ id: `a-${randomUUID()}`, actorId: null, action: result.ok ? 'Email sent' : 'Email not sent', object: subject, note: note.slice(0, 500), eventId: eventId ?? null });
  } catch (e) { console.warn('[mail] audit log failed:', e); }
}

async function send(to: Person[], subject: string, body: Parameters<typeof layout>[0], eventId?: string | null) {
  if (!to.length) return;
  try {
    const { html, text } = layout(body);
    await record(await sendMail({ to: to.map(p => p.email), subject, html, text }), subject, to, eventId);
  } catch (e) { console.warn('[mail] unexpected error:', e); }
}

async function eventFor(id: string) {
  const [e] = await db().select().from(s.events).where(eq(s.events.id, id)).limit(1);
  return e ?? null;
}

/* ---------- 1. Event created ---------- */
export async function notifyEventCreated(eventId: string, byId: string) {
  const e = await eventFor(eventId); if (!e) return;
  const by = (await people([byId]))[0];
  await send(await people([e.organiserId, byId]), `Event created: ${e.name}`, {
    title: 'A new event was created', intro: `${e.name} was created as a draft. Students cannot see it until it is published.`,
    rows: [['Event', e.name], ['Created by', by?.name ?? ''], ['Mode', e.mode === 'team' ? `Team, ${e.teamMin} to ${e.teamMax} members` : 'Individual'], ['Dates', e.startsOn ? `${fmtDate(e.startsOn)} to ${fmtDate(e.endsOn)}` : 'Not set'], ['Next step', 'Add the stages, then publish the event.']],
    link: { label: 'Open the event', path: `/events/${e.id}` },
  }, e.id);
}

/* ---------- 2. Stage added ---------- */
export async function notifyStageAdded(eventId: string, stageId: string, byId: string) {
  const e = await eventFor(eventId); if (!e) return;
  const [st] = await db().select().from(s.stages).where(eq(s.stages.id, stageId)).limit(1); if (!st) return;
  const by = (await people([byId]))[0];
  await send(await people([e.organiserId, byId]), `Stage added: ${st.seq} · ${st.name} (${e.name})`, {
    title: 'A stage was added', intro: `Stage ${st.seq}, ${st.name}, was added to ${e.name}.`,
    rows: [['Event', e.name], ['Stage', `${st.seq} · ${st.name}`], ['Opens', fmt(st.opensAt)], ['Deadline', fmt(st.deadlineAt)], ['Added by', by?.name ?? ''], ['Event status', STATUS_LABEL[e.status]]],
    link: { label: 'Open the event', path: `/events/${e.id}` },
  }, e.id);
}

/* ---------- 3. Event status changed ---------- */
const STATUS_INTRO: Partial<Record<EventStatus, string>> = {
  live: 'The event is published. Students, faculty, judges and the sponsor linked to it can now see it.',
  participation_closed: 'The event is closed for participants. They can no longer submit or reply. Judges and you can add inputs to the last stage only.',
  evaluation_closed: 'Evaluation is closed. Every record of the event is now read-only.',
  disclosed: 'Results are disclosed. Participants and faculty can see the final results and judge feedback.',
};
export async function notifyStatusChanged(eventId: string, from: EventStatus, to: EventStatus, byId: string, note: string) {
  const e = await eventFor(eventId); if (!e) return;
  const by = (await people([byId]))[0];
  const subject = ({ live: 'Event published', participation_closed: 'Closed for participants', evaluation_closed: 'Evaluation closed', disclosed: 'Results disclosed' } as Partial<Record<EventStatus, string>>)[to] ?? STATUS_LABEL[to];
  await send(await people([e.organiserId, byId]), `${subject}: ${e.name}`, {
    title: `${e.name}: ${STATUS_LABEL[to]}`, intro: STATUS_INTRO[to] ?? `The event moved from ${STATUS_LABEL[from]} to ${STATUS_LABEL[to]}.`,
    rows: [['Event', e.name], ['Was', STATUS_LABEL[from]], ['Now', STATUS_LABEL[to]], ['Changed by', by?.name ?? ''], ['Note', note]],
    link: { label: 'Open the event', path: `/events/${e.id}` },
  }, e.id);
}

/* ---------- 4. Forum post waiting for approval ---------- */
export async function notifyForumPending(kind: 'question' | 'reply', questionId: string, title: string, authorId: string, eventId: string | null) {
  const modRoles = (Object.keys(ROLE_PERMISSIONS) as Role[]).filter(r => ROLE_PERMISSIONS[r].includes('forum.moderate'));
  const mods = await db().select({ id: s.users.id, name: s.users.name, email: s.users.email }).from(s.users).where(and(inArray(s.users.role, modRoles), eq(s.users.status, 'active')));
  const author = (await people([authorId]))[0], ev = eventId ? await eventFor(eventId) : null;
  await send(mods, `Forum ${kind} waiting for approval: ${title}`, {
    title: `A forum ${kind} is waiting for approval`, intro: `${author?.name ?? 'Someone'} posted a ${kind}. It is not visible to others until a moderator approves it.`,
    rows: [['Question', title], ['Posted by', author?.name ?? ''], ['Event', ev?.name ?? 'General']],
    link: { label: 'Review it', path: `/forum/${questionId}` },
  }, eventId);
}

/* ---------- 5. Password changed or reset ---------- */
export async function notifyPasswordChanged(userId: string, byId: string | null) {
  const [u] = await people([userId]); if (!u) return;
  const by = byId && byId !== userId ? (await people([byId]))[0] : null;
  await send([u], 'Your password was changed', {
    title: 'Your password was changed',
    intro: by ? `${by.name} set a new password for your account. You were signed out on every device. Ask them for the new password if you have not received it.`
      : 'You changed the password of your account. You were signed out on your other devices.',
    rows: [['Account', u.email], ['When', fmt(new Date())]],
    link: { label: 'Sign in', path: '/login' },
    footer: 'If you did not expect this, contact the organiser straight away.',
  });
}

/* =====================================================================================================
   Participant, judge and faculty emails (added with the pending list, 14 Dec 2026).
   Each also writes an in-app inbox notice. Emails to several people go one per person, so students
   never see each other's addresses; the audit log gets one summary row per send.
   ===================================================================================================== */

async function sendEach(to: Person[], subject: string, body: Parameters<typeof layout>[0], eventId?: string | null, attachments?: Attachment[]) {
  if (!to.length) return;
  const { html, text } = layout(body);
  const sent: Person[] = [], failed: string[] = [];
  for (let i = 0; i < to.length; i += 5) {   // small batches, kind to the ZeptoMail rate limit
    const part = to.slice(i, i + 5);
    const res = await Promise.all(part.map(p => sendMail({ to: p.email, subject, html, text, attachments }).catch(e => ({ ok: false as const, error: String(e) }))));
    res.forEach((r, j) => (r.ok ? sent.push(part[j]) : failed.push(`${part[j].name}: ${r.error}`)));
  }
  try {
    if (sent.length) await record({ ok: true, to: sent.map(p => p.email), cc: [], copiedTo: null, requestId: null }, subject, sent, eventId);
    if (failed.length) await record({ ok: false, error: failed.join('; ').slice(0, 400) }, subject, [], eventId);
  } catch (e) { console.warn('[mail] record failed:', e); }
}

// Everyone in an event with the given roles, with their email (active accounts only)
async function eventPeople(eventId: string, roles: Role[]): Promise<Person[]> {
  const rows = await db().selectDistinct({ id: s.users.id, name: s.users.name, email: s.users.email }).from(s.eventMembers)
    .innerJoin(s.users, eq(s.users.id, s.eventMembers.userId))
    .where(and(eq(s.eventMembers.eventId, eventId), inArray(s.eventMembers.role, roles), eq(s.users.status, 'active')));
  return rows;
}
async function teamPeople(teamId: string): Promise<Person[]> {
  return db().select({ id: s.users.id, name: s.users.name, email: s.users.email }).from(s.teamMembers)
    .innerJoin(s.users, eq(s.users.id, s.teamMembers.userId)).where(and(eq(s.teamMembers.teamId, teamId), eq(s.users.status, 'active')));
}
async function inbox(to: Person[], title: string, body: string, href: string, eventId: string) {
  if (!to.length) return;
  await db().insert(s.notifications).values(to.map(p => ({ id: `n-${randomUUID()}`, userId: p.id, eventId, title, body: body.slice(0, 1000), href })));
}
const clip = (t: string, n = 300) => (t.length > n ? t.slice(0, n - 1) + '…' : t);

/* ---------- 6. Topic decision (team members) ---------- */
export async function notifyTopicDecision(eventId: string, teamId: string, status: 'approved' | 'change', note: string) {
  const e = await eventFor(eventId); if (!e) return;
  const [t] = await db().select().from(s.teams).where(eq(s.teams.id, teamId)).limit(1); if (!t) return;
  const ok = status === 'approved';
  await sendEach(await teamPeople(teamId), ok ? `Topic approved: ${t.name} (${e.name})` : `Please change your topic: ${t.name} (${e.name})`, {
    title: ok ? 'Your topic was approved' : 'Your topic needs a change',
    intro: ok ? `The organiser approved the topic of ${t.name}. You can carry on with the next stage.` : `The organiser asked ${t.name} to change its topic. Read the note, then update the topic with the organiser.`,
    rows: [['Event', e.name], ['Team', t.name], ['Topic', t.topic ?? ''], ['Note', note]],
    link: { label: 'Open your team', path: `/events/${eventId}/teams` },
  }, eventId);
}

/* ---------- 7. Q&A reply (the other side of the ticket) ---------- */
export async function notifyQaReply(eventId: string, ticketId: string, byId: string, byOrganiser: boolean, body: string) {
  const e = await eventFor(eventId); if (!e) return;
  const [tk] = await db().select().from(s.qaTickets).where(eq(s.qaTickets.id, ticketId)).limit(1); if (!tk) return;
  const [team] = await db().select().from(s.teams).where(eq(s.teams.id, tk.teamId)).limit(1);
  const by = (await people([byId]))[0];
  const to = byOrganiser ? await teamPeople(tk.teamId) : await people([e.organiserId]);
  const title = byOrganiser ? `Reply from the organiser: ${tk.subject}` : `${team?.name ?? 'A team'} replied: ${tk.subject}`;
  await inbox(to, title, clip(body), `/events/${eventId}/qa`, eventId);
  await sendEach(to, `${title} (${e.name})`, {
    title, intro: byOrganiser ? 'The organiser replied to your team’s Q&A ticket.' : 'A team replied to a Q&A ticket and is waiting for you.',
    rows: [['Event', e.name], ['Team', team?.name ?? ''], ['Ticket', tk.subject], ['From', by?.name ?? ''], ['Message', clip(body, 600)]],
    link: { label: 'Open Q&A', path: `/events/${eventId}/qa` },
  }, eventId);
}

/* ---------- 8. Results disclosed (everyone in the event) ---------- */
export async function notifyResultsDisclosed(eventId: string) {
  const e = await eventFor(eventId); if (!e) return;
  const to = await eventPeople(eventId, ['participant', 'faculty', 'judge', 'sponsor']);
  await inbox(to, `Results disclosed: ${e.name}`, 'Final results and judge feedback are now available.', `/events/${eventId}/results`, eventId);
  await sendEach(to, `Results disclosed: ${e.name}`, {
    title: `${e.name}: results are out`, intro: 'The organiser has disclosed the final results. Open the event to see them, along with judge feedback for your team.',
    rows: [['Event', e.name], ['Sponsor', e.sponsor ?? ''], ['Prizes', e.prizeEnabled ? 'Winners are asked for payout details on the Prizes tab' : '']],
    link: { label: 'See the results', path: `/events/${eventId}/results` },
  }, eventId);
}

/* ---------- 9. Judges: booking opened ---------- */
export async function notifyBookingOpen(eventId: string, stageId: string) {
  const e = await eventFor(eventId); if (!e) return;
  const [st] = await db().select().from(s.stages).where(eq(s.stages.id, stageId)).limit(1); if (!st) return;
  const [w] = await db().select().from(s.sessionWindows).where(eq(s.sessionWindows.stageId, stageId)).limit(1);
  const to = await eventPeople(eventId, ['judge']);
  await inbox(to, `Session booking is open: ${st.name}`, `Book your slots for ${e.name}.`, `/events/${eventId}/sessions`, eventId);
  await sendEach(to, `Book your session slots: ${st.name} (${e.name})`, {
    title: 'Session booking is open', intro: `The organiser opened booking for ${st.name}. Pick the slots you can judge; the organiser then gives each booked slot to a team and sends a Microsoft Teams invite.`,
    rows: [['Event', e.name], ['Stage', `${st.seq} · ${st.name}`], ['Dates', w ? `${fmtDate(w.fromDate)} to ${fmtDate(w.toDate)}` : ''], ['Daily hours (IST)', w ? `${w.startTime} to ${w.endTime}, ${w.lenMinutes} minutes each` : '']],
    link: { label: 'Book slots', path: `/events/${eventId}/sessions` },
  }, eventId);
}

/* ---------- 10. A team was given a judge's slot (judge digest + team) ---------- */
export async function notifySlotAssigned(eventId: string, slotId: string) {
  const e = await eventFor(eventId); if (!e) return;
  const [sl] = await db().select().from(s.sessionSlots).where(eq(s.sessionSlots.id, slotId)).limit(1); if (!sl?.teamId || !sl.judgeId) return;
  const [team] = await db().select().from(s.teams).where(eq(s.teams.id, sl.teamId)).limit(1);
  const members = await teamPeople(sl.teamId), judge = (await people([sl.judgeId]))[0];
  const when = `${fmt(sl.startsAt)} to ${fmt(sl.endsAt)} IST`;
  if (judge) {
    // The judge's whole schedule for this event, so one email is a digest of every team they will meet
    const mine = await db().select({ startsAt: s.sessionSlots.startsAt, team: s.teams.name }).from(s.sessionSlots)
      .innerJoin(s.stages, eq(s.stages.id, s.sessionSlots.stageId)).innerJoin(s.teams, eq(s.teams.id, s.sessionSlots.teamId))
      .where(and(eq(s.stages.eventId, eventId), eq(s.sessionSlots.judgeId, judge.id))).orderBy(s.sessionSlots.startsAt);
    await inbox([judge], `Team assigned: ${team?.name}`, when, `/events/${eventId}/sessions`, eventId);
    await sendEach([judge], `Team assigned to your slot: ${team?.name} (${e.name})`, {
      title: `${team?.name} will present to you`, intro: `The organiser gave your slot to ${team?.name}. Your schedule for ${e.name} is below.`,
      rows: [['This slot', when], ['Team', `${team?.name} (${members.map(m => m.name).join(', ')})`], ['Topic', team?.topic ?? ''],
        ...mine.map((m, i) => [`Session ${i + 1}`, `${fmt(m.startsAt)} · ${m.team}`] as [string, string])],
      link: { label: 'Open sessions', path: `/events/${eventId}/sessions` },
    }, eventId);
  }
  await inbox(members, `Your session time: ${fmt(sl.startsAt)}`, `With ${judge?.name ?? 'a judge'}`, `/events/${eventId}/sessions`, eventId);
  await sendEach(members, `Your session is booked: ${e.name}`, {
    title: 'Your session time is set', intro: `${team?.name} presents to a judge at the time below. The Microsoft Teams link will appear on the Sessions tab and be emailed to you.`,
    rows: [['Event', e.name], ['When', when], ['Judge', judge?.name ?? '']],
    link: { label: 'See your session', path: `/events/${eventId}/sessions` },
  }, eventId);
}

/* ---------- 11. Judges: finals started ---------- */
export async function notifyFinalsStarted(eventId: string, stageId: string) {
  const e = await eventFor(eventId); if (!e) return;
  const [st] = await db().select().from(s.stages).where(eq(s.stages.id, stageId)).limit(1); if (!st) return;
  const judges = await eventPeople(eventId, ['judge']);
  const assigned = await db().select({ judgeId: s.judgeAssignments.judgeId, team: s.teams.name }).from(s.judgeAssignments)
    .innerJoin(s.teams, eq(s.teams.id, s.judgeAssignments.teamId)).where(eq(s.judgeAssignments.stageId, stageId));
  await inbox(judges, `Finals started: ${st.name}`, `Score your teams for ${e.name}.`, `/events/${eventId}/judging`, eventId);
  for (const j of judges) {
    const mine = assigned.filter(a => a.judgeId === j.id).map(a => a.team);
    await sendEach([j], `Finals started: ${st.name} (${e.name})`, {
      title: 'The finals have started', intro: `The organiser started ${st.name}. Open Judging to score your teams.`,
      rows: [['Event', e.name], ['Stage', `${st.seq} · ${st.name}`], ['Deadline', fmt(st.deadlineAt)], ['Your teams', mine.length ? mine.join(', ') : 'Not assigned yet']],
      link: { label: 'Open judging', path: `/events/${eventId}/judging` },
    }, eventId);
  }
}

/* ---------- 13. Teams meeting created: join link + calendar file (the Online Meetings API sends no invite) ---------- */
function ics(o: { uid: string; start: Date; end: Date; summary: string; url: string; description: string }) {
  const d = (x: Date) => x.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const t = (v: string) => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  // Lines longer than 75 octets are folded (RFC 5545); join links are long
  const fold = (line: string) => { const out: string[] = []; let rest = line; while (Buffer.byteLength(rest) > 74) { let n = 74; while (Buffer.byteLength(rest.slice(0, n)) > 74) n--; out.push(rest.slice(0, n)); rest = rest.slice(n); } out.push(rest); return out.join('\r\n '); };
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PlacementHub//Competitions//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${o.uid}@placementhub.online`, `DTSTAMP:${d(new Date())}`, `DTSTART:${d(o.start)}`, `DTEND:${d(o.end)}`,
    `SUMMARY:${t(o.summary)}`, 'LOCATION:Microsoft Teams', `URL:${o.url}`, `DESCRIPTION:${t(o.description)}`, 'END:VEVENT', 'END:VCALENDAR']
    .map(fold).join('\r\n') + '\r\n';
}
export async function notifyMeetingCreated(eventId: string, slotId: string) {
  const e = await eventFor(eventId); if (!e) return;
  const [sl] = await db().select().from(s.sessionSlots).where(eq(s.sessionSlots.id, slotId)).limit(1); if (!sl?.meetUrl || !sl.teamId) return;
  const [team] = await db().select().from(s.teams).where(eq(s.teams.id, sl.teamId)).limit(1);
  const members = await teamPeople(sl.teamId), judge = sl.judgeId ? (await people([sl.judgeId]))[0] : undefined;
  const summary = `${e.name}: ${team?.name ?? 'session'}${judge ? ` with ${judge.name}` : ''}`;
  const file = ics({ uid: slotId, start: sl.startsAt, end: sl.endsAt, summary, url: sl.meetUrl, description: `Join the Microsoft Teams meeting: ${sl.meetUrl}` });
  const att: Attachment[] = [{ name: 'session.ics', mimeType: 'text/calendar', content: Buffer.from(file).toString('base64') }];
  const rows: [string, string][] = [['Event', e.name], ['When', `${fmt(sl.startsAt)} to ${fmt(sl.endsAt)} IST`], ['Team', `${team?.name ?? ''} (${members.map(m => m.name).join(', ')})`], ['Judge', judge?.name ?? ''], ['Join link', sl.meetUrl]];
  await sendEach([...members, ...(judge ? [judge] : [])], `Microsoft Teams session: ${fmt(sl.startsAt)} (${e.name})`, {
    title: 'Your Microsoft Teams session', intro: 'Join with the link below at the session time; open the attached file to add it to your calendar. You go straight in, without a lobby. The session is recorded.',
    rows, link: { label: 'Open your session', path: `/events/${eventId}/sessions` },
  }, eventId, att);
}

/* ---------- 12. Session reminders (run every few minutes by the cron job) ----------
   The organiser sets up to 5 reminder times (System: Session reminders), for example 1 day, 4 hours and 30 minutes before.
   Every session that a judge booked reminds the judge. When a team has the slot, the team's members are reminded too.
   Each reminder goes out once per person: the log has one row per slot, reminder time and audience. A team given the slot later
   gets its own reminders, and the judge is not mailed twice.
   Reminders whose time passed more than GRACE_MINUTES ago are skipped (a slot booked late), but still logged, so they do not
   arrive later. If two are due at once only the closest one is sent. */
export async function sendSessionReminders(now = new Date(), offsetsOverride?: number[]) {
  const offsets = offsetsOverride ?? await getOffsets();
  if (!offsets.length) return { checked: 0, reminded: 0, off: true };
  const horizon = new Date(now.getTime() + offsets[offsets.length - 1] * 60_000);
  const slots = await db().select({ slot: s.sessionSlots, eventId: s.stages.eventId, stage: s.stages.name }).from(s.sessionSlots)
    .innerJoin(s.stages, eq(s.stages.id, s.sessionSlots.stageId)).innerJoin(s.events, eq(s.events.id, s.stages.eventId))
    .where(and(isNotNull(s.sessionSlots.judgeId), gt(s.sessionSlots.startsAt, now), lte(s.sessionSlots.startsAt, horizon),
      inArray(s.events.status, ['live', 'participation_closed']), isNull(s.events.archivedAt), isNull(s.stages.deletedAt)));
  if (!slots.length) return { checked: 0, reminded: 0 };
  const logged = await db().select().from(s.sessionReminderLog).where(inArray(s.sessionReminderLog.slotId, slots.map(x => x.slot.id)));
  const done = new Set(logged.map(l => `${l.slotId}|${l.audience}|${l.offsetMinutes}`));
  let sent = 0;
  for (const d of slots) {
    const startMs = d.slot.startsAt.getTime();
    const due = offsets.filter(o => now.getTime() >= startMs - o * 60_000);   // the time of this reminder has come
    if (!due.length) continue;
    const e = await eventFor(d.eventId); if (!e) continue;
    for (const audience of ['judge', ...(d.slot.teamId ? [`team:${d.slot.teamId}`] : [])]) {
      const unsent = due.filter(o => !done.has(`${d.slot.id}|${audience}|${o}`));
      if (!unsent.length) continue;
      // Claim first, so two overlapping runs never send twice
      const claimed: number[] = [];
      for (const o of unsent) {
        const r = await db().insert(s.sessionReminderLog).values({ slotId: d.slot.id, offsetMinutes: o, audience }).onConflictDoNothing().returning({ id: s.sessionReminderLog.slotId });
        if (r.length) claimed.push(o);
      }
      if (!claimed.length) continue;
      const closest = Math.min(...claimed);
      if ((now.getTime() - (startMs - closest * 60_000)) / 60_000 > GRACE_MINUTES) continue;   // missed: logged, not sent
      const judge = (await people([d.slot.judgeId]))[0];
      const [team] = d.slot.teamId ? await db().select().from(s.teams).where(eq(s.teams.id, d.slot.teamId)).limit(1) : [];
      const members = team ? await teamPeople(team.id) : [];
      const rows: [string, string][] = [['Event', e.name], ['Stage', d.stage], ['When', `${fmt(d.slot.startsAt)} to ${fmt(d.slot.endsAt)} IST`], ['Starts in', `about ${labelOffset(closest)}`],
        ['Team', team ? `${team.name} (${members.map(m => m.name).join(', ')})` : 'Not assigned yet'], ['Judge', judge?.name ?? ''], ['Microsoft Teams', d.slot.meetUrl ?? 'The link is created when the organiser assigns a team']];
      const path = `/events/${e.id}/sessions`, when = `${fmt(d.slot.startsAt)} (in ${labelOffset(closest)})`;
      if (audience === 'judge' && judge) {
        await inbox([judge], `Session reminder: ${fmt(d.slot.startsAt)}`, team?.name ?? 'Open slot', path, e.id);
        await sendEach([judge], `Reminder: session in ${labelOffset(closest)}, ${fmt(d.slot.startsAt)} (${e.name})`, { title: 'You have a session coming up', intro: `This is a reminder of a session you booked. It starts in about ${labelOffset(closest)}.`, rows, link: { label: 'Open sessions', path } }, e.id);
        sent++;
      } else if (audience !== 'judge' && members.length) {
        await inbox(members, `Session reminder: ${fmt(d.slot.startsAt)}`, `With ${judge?.name ?? 'a judge'}`, path, e.id);
        await sendEach(members, `Reminder: your session in ${labelOffset(closest)}, ${fmt(d.slot.startsAt)} (${e.name})`, { title: 'Your session is coming up', intro: `${team!.name} presents to a judge at ${when}.`, rows, link: { label: 'Open your session', path } }, e.id);
        sent++;
      }
    }
  }
  return { checked: slots.length, reminded: sent };
}
/* ---------- 12b. Fallback when the 5-minute timer is not running: sessions in the next 36 hours, once per slot ----------
   The Vercel plan only allows a daily job. The precise reminders (sendSessionReminders above) need a timer that calls the job every 5 minutes with ?precise=1.
   Until that timer runs, the daily job uses this older behaviour, so judges and teams still get one reminder. */
export async function sendDailyReminders(now = new Date()) {
  const until = new Date(now.getTime() + 36 * 3600_000);
  const due = await db().select({ slot: s.sessionSlots, eventId: s.stages.eventId, stage: s.stages.name }).from(s.sessionSlots)
    .innerJoin(s.stages, eq(s.stages.id, s.sessionSlots.stageId)).innerJoin(s.events, eq(s.events.id, s.stages.eventId))
    .where(and(isNotNull(s.sessionSlots.judgeId), isNull(s.sessionSlots.remindedAt), gt(s.sessionSlots.startsAt, now), lt(s.sessionSlots.startsAt, until), eq(s.events.status, 'live')));
  let sent = 0;
  for (const d of due) {
    // Claim the slot first, so two overlapping runs never send twice
    const claimed = await db().update(s.sessionSlots).set({ remindedAt: new Date() }).where(and(eq(s.sessionSlots.id, d.slot.id), isNull(s.sessionSlots.remindedAt))).returning({ id: s.sessionSlots.id });
    if (!claimed.length) continue;
    const e = await eventFor(d.eventId); if (!e) continue;
    const judge = (await people([d.slot.judgeId]))[0];
    const [team] = d.slot.teamId ? await db().select().from(s.teams).where(eq(s.teams.id, d.slot.teamId)).limit(1) : [];
    const members = team ? await teamPeople(team.id) : [];
    const rows: [string, string][] = [['Event', e.name], ['Stage', d.stage], ['When', `${fmt(d.slot.startsAt)} to ${fmt(d.slot.endsAt)} IST`],
      ['Team', team ? `${team.name} (${members.map(m => m.name).join(', ')})` : 'Not assigned yet'], ['Judge', judge?.name ?? ''], ['Microsoft Teams', d.slot.meetUrl ?? 'The invite is in your calendar once the organiser creates it']];
    const link = { label: 'Open sessions', path: `/events/${e.id}/sessions` };
    if (judge) { await inbox([judge], `Session reminder: ${fmt(d.slot.startsAt)}`, team?.name ?? 'Open slot', link.path, e.id);
      await sendEach([judge], `Reminder: session at ${fmt(d.slot.startsAt)} (${e.name})`, { title: 'You have a session coming up', intro: 'This is a reminder of a session you booked.', rows, link }, e.id); }
    if (members.length) { await inbox(members, `Session reminder: ${fmt(d.slot.startsAt)}`, `With ${judge?.name ?? 'a judge'}`, `/events/${e.id}/sessions`, e.id);
      await sendEach(members, `Reminder: your session at ${fmt(d.slot.startsAt)} (${e.name})`, { title: 'Your session is coming up', intro: `${team!.name} presents to a judge at the time below.`, rows, link: { label: 'Open your session', path: `/events/${e.id}/sessions` } }, e.id); }
    sent++;
  }
  return { checked: due.length, reminded: sent };
}

/* ---------- 14. A certificate was uploaded (or replaced) for a participant ---------- */
export async function notifyCertificate(eventId: string, userId: string, replaced: boolean) {
  const e = await eventFor(eventId); if (!e) return;
  const [u] = await db().select({ id: s.users.id, name: s.users.name, email: s.users.email, code: s.users.participantCode, status: s.users.status }).from(s.users).where(eq(s.users.id, userId)).limit(1);
  if (!u || u.status !== 'active') return;
  const to: Person[] = [{ id: u.id, name: u.name, email: u.email }], path = `/events/${eventId}/certificates`;
  const title = replaced ? 'Your certificate was updated' : 'Your certificate is ready';
  await inbox(to, `${title}: ${e.name}`, 'Open the Certificates tab to see it and download it.', path, eventId);
  await sendEach(to, `${title}: ${e.name}`, {
    title, intro: replaced ? `Your certificate for ${e.name} was replaced with a new file. The earlier one is no longer available.` : `Your certificate for ${e.name} has been uploaded. You can preview it and download it from the event.`,
    rows: [['Event', e.name], ['Participant', u.name], ['Participant ID', u.code ?? '']], link: { label: 'View and download your certificate', path },
  }, eventId);
}

/* ---------- Test from System settings ---------- */
export async function sendTestEmail(userId: string): Promise<MailResult> {
  const [u] = await people([userId]); if (!u) return { ok: false, error: 'Account not found' };
  const subject = 'Test email from PlacementHub Competitions';
  const { html, text } = layout({ title: 'Email is working', intro: 'This is a test sent from System settings. If you can read it, ZeptoMail is set up correctly.', rows: [['Sent to', u.email], ['When', fmt(new Date())]] });
  const r = await sendMail({ to: u.email, subject, html, text });
  await record(r, subject, [u]);
  return r;
}

/* ---------- Invitation and forgotten password ----------
   Sent to the person directly, so the account does not have to be active yet (an invited account is not). */
export async function notifyInvite(userId: string, token: string) {
  const [u] = await db().select({ id: s.users.id, name: s.users.name, email: s.users.email, role: s.users.role }).from(s.users).where(eq(s.users.id, userId)).limit(1);
  if (!u) return;
  await send([u], 'Your Competition Management System account', {
    title: `Welcome, ${u.name}`, intro: 'An account was created for you. Choose a password to start. The link works for 7 days and only once.',
    rows: [['Sign in with', u.email]], link: { label: 'Choose your password', path: `/reset-password?token=${token}` },
    footer: 'If you were not expecting this email, you can ignore it. Nothing happens until the link is used.',
  });
}

export async function notifyPasswordReset(userId: string, token: string) {
  const [u] = await db().select({ id: s.users.id, name: s.users.name, email: s.users.email }).from(s.users).where(and(eq(s.users.id, userId), eq(s.users.status, 'active'))).limit(1);
  if (!u) return;
  await send([u], 'Reset your password', {
    title: 'Reset your password', intro: 'Someone asked to reset the password of this account. If it was you, use the button. The link works for 1 hour and only once.',
    link: { label: 'Choose a new password', path: `/reset-password?token=${token}` },
    footer: 'If you did not ask for this, ignore this email. Your password stays as it is.',
  });
}

/* ---------- Student registration: email confirmation, link to a college, student list to a college ---------- */
export async function notifyVerifyEmail(userId: string, token: string) {
  const [u] = await db().select({ id: s.users.id, name: s.users.name, email: s.users.email, college: s.users.college }).from(s.users).where(eq(s.users.id, userId)).limit(1);
  if (!u) return;
  await send([u], 'Confirm your email address', {
    title: `Confirm your email, ${u.name}`, intro: 'You registered for the competitions. Confirm that this email address is yours to finish. The link works for 2 days.',
    rows: [['College', u.college ?? '']], link: { label: 'Confirm my email', path: `/verify-email?token=${token}` },
    footer: 'If you did not register, ignore this email. The account stays closed until the link is used.',
  });
}

// College mails go to the college's one contact email, with the CC address from System settings. Never throws.
async function collegeMail(collegeId: string, byId: string, kind: 'link' | 'list'): Promise<{ ok: true; to: string; cc: string } | { ok: false; error: string }> {
  try {
    const [c] = await db().select().from(s.colleges).where(eq(s.colleges.id, collegeId)).limit(1);
    if (!c) return { ok: false, error: 'This college no longer exists.' };
    if (!c.contactEmail) return { ok: false, error: `${c.name} has no contact email yet.` };
    const cc = (await getSetting('cc_email')).trim();
    const person: Person = { id: c.id, name: c.name, email: c.contactEmail };
    let subject: string, body: Parameters<typeof layout>[0], attachments: Attachment[] | undefined;
    if (kind === 'link') {
      if (!c.joinCode) return { ok: false, error: 'This college has no registration link yet.' };
      const state = joinState(c);
      if (state !== 'ok') return { ok: false, error: state === 'off' ? 'The link is switched off. Switch it on before sending.' : 'The link has expired. Extend it before sending.' };
      // The text comes from System settings (Email to colleges); a default draft is used until the organiser edits it
      const tpl = await getLinkTemplate();
      const vars = { college: c.name, link: joinUrl(c.joinCode), valid_until: c.joinExpiresAt ? fmt(c.joinExpiresAt) : 'further notice' };
      subject = fillTemplate(tpl.subject, vars);
      body = {
        title: subject, intro: '',
        more: fillTemplate(tpl.body, vars).split(/\n{2,}/).map(x => x.trim()).filter(Boolean),
        link: { label: 'This is your unique link', path: joinPath(c.joinCode) },
        footer: 'Sent by the organisers of the competitions. Write to the organiser if the link stops working.',
      };
    } else {
      const csv = await collegeStudentsCsv(c.name);
      subject = `Registered students: ${c.name}`;
      body = {
        title: `Registered students: ${c.name}`,
        intro: 'The attached file lists the students who registered for your college, with the status of their email confirmation. Please check that every name belongs to your college and tell the organiser about any that do not.',
        rows: [['College', c.name], ['Students', String(csv.count)], ['As of', fmt(new Date())]],
        footer: 'Sent by the organisers of the competitions.',
      };
      attachments = [{ name: `${c.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'college'}-students.csv`, mimeType: 'text/csv', content: Buffer.from(csv.text, 'utf8').toString('base64') }];
    }
    const { html, text } = layout(body);
    const r = await sendMail({ to: person.email, cc: cc || undefined, subject, html, text, attachments });
    await record(r, subject, [person]);
    if (!r.ok) return { ok: false, error: r.error };
    const now = new Date();
    await db().update(s.colleges).set(kind === 'link' ? { joinSentAt: now, joinSentBy: byId } : { listSentAt: now, listSentBy: byId }).where(eq(s.colleges.id, c.id));
    return { ok: true, to: person.email, cc: r.cc.join(', ') };
  } catch (e) { return { ok: false, error: 'Unexpected error: ' + (e instanceof Error ? e.message : String(e)) }; }
}
export const notifyCollegeLink = (collegeId: string, byId: string) => collegeMail(collegeId, byId, 'link');
export const notifyCollegeList = (collegeId: string, byId: string) => collegeMail(collegeId, byId, 'list');
