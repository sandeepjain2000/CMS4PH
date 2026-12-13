/* The few emails the system sends, kept deliberately minimal. Most go to the organiser.

   To the event's organiser (and the organiser who made the change, if different):
     1. Event created            2. Stage added
     3. Event status changed: published, closed for participants, closed for judges and organiser, results disclosed
   To everyone who moderates the forum (organisers):
     4. A forum question or reply is waiting for approval
   To the account holder (security):
     5. Password changed by the user, or reset by an administrator

   Call these with after() from next/server, so the email goes out after the page has responded and a slow or
   failed send never blocks or breaks the action. Each send is written to the audit log. */
import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import type { EventStatus, Role } from '@/db/schema';
import { ROLE_PERMISSIONS } from '@/lib/permissions';
import { STATUS_LABEL } from '@/lib/events';
import { fmt, fmtDate } from '@/lib/format';
import { layout, sendMail, type MailResult } from '@/lib/mail';

type Person = { id: string; name: string; email: string };

async function people(ids: (string | null | undefined)[]): Promise<Person[]> {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  if (!list.length) return [];
  return db().select({ id: s.users.id, name: s.users.name, email: s.users.email }).from(s.users).where(and(inArray(s.users.id, list), eq(s.users.status, 'active')));
}

// Record the outcome; the audit log is the delivery history
async function record(result: MailResult, subject: string, to: Person[], eventId?: string | null) {
  const who = to.map(p => p.name).join(', ');
  const note = result.ok ? `To ${who}${result.copiedTo ? ` (QA copy to ${result.copiedTo})` : ''}` : result.skipped ? `Not sent: ${result.error}` : `Failed: ${result.error}`;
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

/* ---------- Test from System settings ---------- */
export async function sendTestEmail(userId: string): Promise<MailResult> {
  const [u] = await people([userId]); if (!u) return { ok: false, error: 'Account not found' };
  const subject = 'Test email from PlacementHub Competitions';
  const { html, text } = layout({ title: 'Email is working', intro: 'This is a test sent from System settings. If you can read it, ZeptoMail is set up correctly.', rows: [['Sent to', u.email], ['When', fmt(new Date())]] });
  const r = await sendMail({ to: u.email, subject, html, text });
  await record(r, subject, [u]);
  return r;
}
