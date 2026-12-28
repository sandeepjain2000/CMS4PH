'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { newJoinCode, newJoinExpiry } from '@/lib/college-join';
import { db, schema as s } from '@/db';
import type { TicketStatus } from '@/db/schema';
import { currentUser } from '@/lib/session';
import { fmt } from '@/lib/format';
import { recordAudit } from '@/lib/audit';
import { canManageEvents, getEventFor, isDate, isEditable, stagesOf } from '@/lib/events';
import { canSubmitNow, latestSubmission, MAPS_OK, membersOfTeam, myTeam, notify } from '@/lib/compete';
import { checkTeamsConnection } from '@/lib/graph';
import { dropMeeting, ensureMeeting } from '@/lib/session-meetings';
import { notifyBookingOpen, notifyFinalsStarted, notifyQaReply, notifySlotAssigned, notifyTopicDecision } from '@/lib/notify';

export type State = { error?: string; ok?: string };

const str = (f: FormData, k: string, max = 4000) => String(f.get(k) ?? '').trim().slice(0, max);
const nid = (p: string) => `${p}-${randomUUID()}`;
const refresh = (eventId: string, path = '') => { revalidatePath(`/events/${eventId}${path}`); revalidatePath('/inbox'); revalidatePath('/'); };

async function ctx(eventId: string) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const found = await getEventFor(u, eventId);
  if (!found) throw new Error('Event not found.');
  return { u, ...found, org: canManageEvents(u) };
}

async function audit(actorId: string | null, action: string, object: string, note: string, eventId: string) {
  await db().insert(s.auditLog).values({ id: nid('a'), actorId, action, object, note, eventId });
}

// Readable names for the audit trail ("Quantum Ledger Â· Final evaluation") instead of ids
async function teamLabel(teamId: string, stageId?: string) {
  const [t] = await db().select({ n: s.teams.name }).from(s.teams).where(eq(s.teams.id, teamId)).limit(1);
  if (!stageId) return t?.n ?? teamId;
  const [st] = await db().select({ n: s.stages.name }).from(s.stages).where(eq(s.stages.id, stageId)).limit(1);
  return `${t?.n ?? teamId} Â· ${st?.n ?? stageId}`;
}
const stageName = async (stageId: string) => (await db().select({ n: s.stages.name }).from(s.stages).where(eq(s.stages.id, stageId)).limit(1))[0]?.n ?? stageId;
const userName = async (id: string) => (await db().select({ n: s.users.name }).from(s.users).where(eq(s.users.id, id)).limit(1))[0]?.n ?? id;

/* ---------- teams ---------- */
export async function saveTeam(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80);
  const { u, event: e, org } = await ctx(eventId);
  if (!org) return { error: 'Only the organiser can add a team.' };
  if (!isEditable(e)) return { error: 'This event is read-only.' };
  const name = str(f, 'name', 80), topic = str(f, 'topic', 200), leadId = str(f, 'leadId', 80);
  const members = str(f, 'members', 2000).split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
  if (!name) return { error: 'Enter a team name.' };
  if (!leadId) return { error: 'Choose a team lead.' };
  const ids = [...new Set([leadId, ...members])];
  const found = await db().select({ id: s.users.id }).from(s.users).where(inArray(s.users.id, ids));
  if (found.length !== ids.length) {
    const ok = new Set(found.map(x => x.id));
    const missing = ids.filter(id => !ok.has(id));
    return { error: `Unknown user id${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Use ids from the people list, separated by commas or spaces.` };
  }
  const id = nid('t');
  try {
    await db().insert(s.teams).values({ id, eventId, name, leadId, topic: topic || null, topicStatus: topic ? 'pending' : 'approved' });
    await db().insert(s.teamMembers).values(ids.map(userId => ({ teamId: id, userId })));
    for (const userId of ids) {
      await db().insert(s.eventMembers).values({ eventId, userId, role: 'participant' }).onConflictDoNothing();
    }
  } catch {
    return { error: 'Could not save the team. Check the member ids and try again.' };
  }
  await audit(u.id, 'Created team', name, topic, eventId);
  refresh(eventId, '/teams');
  return { ok: 'Team saved.' };
}

export async function setTopicStatus(f: FormData): Promise<void> {
  const eventId = str(f, 'eventId', 80), teamId = str(f, 'teamId', 80);
  const { u, org } = await ctx(eventId);
  if (!org) throw new Error('Only the organiser can decide a topic.');
  const status = str(f, 'topicStatus', 20);
  const note = str(f, 'topicNote', 500);
  if (status !== 'approved' && status !== 'change') return;
  await db().update(s.teams).set({ topicStatus: status, topicNote: note || null }).where(eq(s.teams.id, teamId));
  const [t] = await db().select().from(s.teams).where(eq(s.teams.id, teamId)).limit(1);
  if (t) {
    const mem = await membersOfTeam(teamId);
    after(() => notify(mem.map(m => m.id), status === 'approved' ? 'Your topic was approved' : 'Please change your topic', note || t.topic || '', `/events/${eventId}/teams`, eventId));
    after(() => notifyTopicDecision(eventId, teamId, status, note));
    await audit(u.id, status === 'approved' ? 'Approved topic' : 'Flagged topic', t.name, note, eventId);
  }
  refresh(eventId, '/teams');
}

export async function setTeamStatus(f: FormData): Promise<void> {
  const eventId = str(f, 'eventId', 80), teamId = str(f, 'teamId', 80);
  const { u, org } = await ctx(eventId);
  if (!org) throw new Error('Only the organiser can change a team.');
  const status = str(f, 'status', 20) as 'active' | 'closed' | 'eliminated';
  if (!['active', 'closed', 'eliminated'].includes(status)) return;
  await db().update(s.teams).set({ status, closedReason: str(f, 'closedReason', 300) || null }).where(eq(s.teams.id, teamId));
  const [t] = await db().select().from(s.teams).where(eq(s.teams.id, teamId)).limit(1);
  if (t) await audit(u.id, 'Changed team status', t.name, status, eventId);
  refresh(eventId, '/teams');
}

/* ---------- submissions ---------- */
export async function saveSubmission(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80), stageId = str(f, 'stageId', 80);
  const { u, event: e } = await ctx(eventId);
  const team = await myTeam(eventId, u.id);
  if (!team) return { error: 'You are not on a team in this event.' };
  const [st] = (await stagesOf(eventId)).filter(x => x.id === stageId);
  if (!st) return { error: 'Stage not found.' };
  if (!canSubmitNow(e, st, team)) return { error: 'This stage is not open for submissions.' };
  const submit = str(f, 'intent', 12) === 'submit';
  const summary = str(f, 'summary', 2000);
  let files: { name: string; key?: string; size?: number }[] = [];
  try { files = JSON.parse(str(f, 'filesJson', 8000) || '[]'); } catch { files = []; }
  files = files.filter(x => x && x.name && (!x.key || String(x.key).startsWith('competitions/')));
  const links = str(f, 'links', 2000).split('\n').map(x => x.trim()).filter(Boolean).map(url => ({ url, label: url }));
  if (submit && !summary && !files.length && !links.length) return { error: 'Add a summary, a file or a link.' };
  const latest = await latestSubmission(team.id, stageId);
  const version = latest ? (latest.status === 'draft' ? latest.version : latest.version + 1) : 1;
  if (latest && latest.status === 'submitted' && version > 3) return { error: 'Up to 3 versions per stage.' };
  const row = { teamId: team.id, stageId, version, status: (submit ? 'submitted' : 'draft') as 'draft' | 'submitted', summary, files: JSON.stringify(files), links: JSON.stringify(links), byId: u.id };
  if (latest && latest.status === 'draft') await db().update(s.submissions).set(row).where(eq(s.submissions.id, latest.id));
  else await db().insert(s.submissions).values({ id: nid('s'), ...row });
  await audit(u.id, submit ? 'Submitted' : 'Saved draft', `${team.name} · ${st.name}`, `v${version}`, eventId);
  refresh(eventId, '/submissions');
  return { ok: submit ? 'Submitted.' : 'Draft saved.' };
}

/* ---------- Q&A ---------- */
export async function openTicket(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80);
  const { u, org, event: e } = await ctx(eventId);
  if (!org) return { error: 'Only the organiser opens Q&A tickets.' };
  if (!isEditable(e)) return { error: 'This event is read-only.' };
  const teamId = str(f, 'teamId', 80), stageId = str(f, 'stageId', 80), subject = str(f, 'subject', 160), body = str(f, 'body', 2000);
  if (!teamId || !stageId || !subject || !body) return { error: 'Choose a team and a stage, and write the question.' };
  const id = nid('q');
  await db().insert(s.qaTickets).values({ id, eventId, teamId, stageId, subject, status: 'awaiting_team' });
  await db().insert(s.qaMessages).values({ id: nid('qm'), ticketId: id, byId: u.id, body });
  const mem = await membersOfTeam(teamId);
  after(() => notify(mem.map(m => m.id), `New question: ${subject}`, body, `/events/${eventId}/qa`, eventId));
  await audit(u.id, 'Opened ticket', subject, teamId, eventId);
  refresh(eventId, '/qa');
  return { ok: 'Ticket opened.' };
}

export async function replyTicket(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80), ticketId = str(f, 'ticketId', 80), body = str(f, 'body', 2000);
  const { u, org } = await ctx(eventId);
  if (!body) return { error: 'Write a reply.' };
  const [tk] = await db().select().from(s.qaTickets).where(eq(s.qaTickets.id, ticketId)).limit(1);
  if (!tk) return { error: 'Ticket not found.' };
  const team = await myTeam(eventId, u.id);
  if (!org && team?.id !== tk.teamId) return { error: 'This ticket is not yours.' };
  await db().insert(s.qaMessages).values({ id: nid('qm'), ticketId, byId: u.id, body });
  const next: TicketStatus = org ? 'awaiting_team' : 'awaiting_organiser';
  await db().update(s.qaTickets).set({ status: next }).where(eq(s.qaTickets.id, ticketId));
  after(() => notifyQaReply(eventId, ticketId, u.id, org, body));
  refresh(eventId, '/qa');
  return { ok: 'Reply sent.' };
}

export async function setTicketStatus(f: FormData): Promise<void> {
  const eventId = str(f, 'eventId', 80), ticketId = str(f, 'ticketId', 80);
  const { u, org } = await ctx(eventId);
  if (!org) throw new Error('Only the organiser can close a ticket.');
  const status = str(f, 'status', 30) as TicketStatus;
  if (!['resolved', 'reopened', 'awaiting_team'].includes(status)) return;
  await db().update(s.qaTickets).set({ status }).where(eq(s.qaTickets.id, ticketId));
  const [tk] = await db().select({ subject: s.qaTickets.subject }).from(s.qaTickets).where(eq(s.qaTickets.id, ticketId)).limit(1);
  await audit(u.id, 'Changed ticket status', tk?.subject ?? ticketId, status.replace('_', ' '), eventId);
  refresh(eventId, '/qa');
}

/* ---------- judging ---------- */
export async function saveEval(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80), stageId = str(f, 'stageId', 80), teamId = str(f, 'teamId', 80);
  const { u, org, event: e } = await ctx(eventId);
  if (e.status === 'evaluation_closed' || e.status === 'disclosed') return { error: 'Evaluation is closed.' };
  const submit = str(f, 'intent', 12) === 'submit';
  const criteria = await db().select().from(s.rubricCriteria).where(eq(s.rubricCriteria.eventId, eventId));
  const scores: Record<string, number> = {};
  for (const c of criteria) {
    const n = Number(str(f, 'score_' + c.key, 4));
    if (Number.isFinite(n)) scores[c.key] = Math.max(0, Math.min(10, n));
  }
  const rec = str(f, 'rec', 40), internal = str(f, 'internal', 2000), external = str(f, 'external', 2000);
  const [existing] = await db().select().from(s.evaluations).where(and(eq(s.evaluations.stageId, stageId), eq(s.evaluations.teamId, teamId), eq(s.evaluations.judgeId, u.id))).limit(1);
  const row = { scores: JSON.stringify(scores), rec, internal, external, status: (submit ? 'submitted' : 'draft') as 'draft' | 'submitted', organiserReview: org && u.role !== 'judge' };
  if (existing) await db().update(s.evaluations).set(row).where(eq(s.evaluations.id, existing.id));
  else await db().insert(s.evaluations).values({ id: nid('v'), teamId, stageId, judgeId: u.id, ...row });
  if (org && rec) await db().insert(s.stageResults).values({ stageId, teamId, decision: rec }).onConflictDoUpdate({ target: [s.stageResults.stageId, s.stageResults.teamId], set: { decision: rec } });
  await audit(u.id, submit ? 'Submitted evaluation' : 'Saved evaluation draft', await teamLabel(teamId, stageId), rec ? `Recommendation: ${rec}` : '', eventId);
  refresh(eventId, '/judging');
  return { ok: submit ? 'Evaluation submitted.' : 'Draft saved.' };
}

export async function publishStage(f: FormData): Promise<void> {
  const eventId = str(f, 'eventId', 80), stageId = str(f, 'stageId', 80);
  const { u, org } = await ctx(eventId);
  if (!org) throw new Error('Only the organiser can publish results.');
  // Roll submitted judge (and organiser) recommendations into stage results so the Results page shows them.
  const evals = await db().select().from(s.evaluations).where(and(eq(s.evaluations.stageId, stageId), eq(s.evaluations.status, 'submitted')));
  const byTeam = new Map<string, typeof evals>();
  for (const ev of evals) {
    const list = byTeam.get(ev.teamId) ?? [];
    list.push(ev);
    byTeam.set(ev.teamId, list);
  }
  for (const [teamId, list] of byTeam) {
    const preferred = list.find(x => x.organiserReview && x.rec) || list.find(x => x.rec) || list[0];
    const decision = (preferred?.rec || '').trim() || 'Reviewed';
    await db().insert(s.stageResults).values({ stageId, teamId, decision })
      .onConflictDoUpdate({ target: [s.stageResults.stageId, s.stageResults.teamId], set: { decision } });
  }
  await db().insert(s.stagePublished).values({ stageId, byId: u.id }).onConflictDoNothing();
  await audit(u.id, 'Published stage results', stageId, '', eventId);
  refresh(eventId, '/results');
}

export async function assignJudge(f: FormData): Promise<void> {
  const eventId = str(f, 'eventId', 80), stageId = str(f, 'stageId', 80), teamId = str(f, 'teamId', 80), judgeId = str(f, 'judgeId', 80);
  const { u, org } = await ctx(eventId);
  if (!org) throw new Error('Only the organiser can assign judges.');
  if (!judgeId) await db().delete(s.judgeAssignments).where(and(eq(s.judgeAssignments.stageId, stageId), eq(s.judgeAssignments.teamId, teamId)));
  else await db().insert(s.judgeAssignments).values({ stageId, teamId, judgeId }).onConflictDoUpdate({ target: [s.judgeAssignments.stageId, s.judgeAssignments.teamId], set: { judgeId } });
  await audit(u.id, judgeId ? 'Assigned judge' : 'Removed judge assignment', await teamLabel(teamId, stageId), judgeId ? await userName(judgeId) : '', eventId);
  refresh(eventId, '/judging');
}

export async function startFinals(f: FormData): Promise<void> {
  const eventId = str(f, 'eventId', 80), stageId = str(f, 'stageId', 80);
  const { u, org } = await ctx(eventId);
  if (!org) throw new Error('Only the organiser can start the finals.');
  const started = await db().insert(s.finalsStarted).values({ stageId }).onConflictDoNothing().returning({ stageId: s.finalsStarted.stageId });
  if (started.length) { after(() => notifyFinalsStarted(eventId, stageId)); await audit(u.id, 'Started finals', await stageName(stageId), '', eventId); }   // only the first time
  refresh(eventId, '/judging');
}

/* ---------- sessions / Teams ---------- */
function expandSlots(fromDate: string, toDate: string, startTime: string, endTime: string, len: number, skipWeekends: boolean) {
  const slots: { start: Date; end: Date }[] = [];
  const [sh, sm] = startTime.split(':').map(Number), [eh, em] = endTime.split(':').map(Number);
  const day = new Date(fromDate + 'T00:00:00+05:30'), last = new Date(toDate + 'T00:00:00+05:30');
  for (let d = new Date(day); d <= last; d.setDate(d.getDate() + 1)) {
    if (skipWeekends && (d.getDay() === 0 || d.getDay() === 6)) continue;
    const y = d.toISOString().slice(0, 10);
    const start = new Date(`${y}T${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}:00+05:30`);
    const end = new Date(`${y}T${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}:00+05:30`);
    for (let t = start.getTime(); t + len * 60000 <= end.getTime(); t += len * 60000) {
      slots.push({ start: new Date(t), end: new Date(t + len * 60000) });
    }
  }
  return slots;
}

export async function saveSessionWindow(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80), stageId = str(f, 'stageId', 80);
  const { u, org, event: e } = await ctx(eventId);
  if (!org) return { error: 'Only the organiser can set the booking window.' };
  if (!isEditable(e)) return { error: 'This event is read-only.' };
  const fromDate = str(f, 'fromDate', 10), toDate = str(f, 'toDate', 10), startTime = str(f, 'startTime', 5), endTime = str(f, 'endTime', 5);
  const len = Number(str(f, 'lenMinutes', 4)) || 60, skipWeekends = f.get('skipWeekends') === 'on';
  if (!isDate(fromDate) || !isDate(toDate)) return { error: 'Enter the date range.' };
  await db().insert(s.sessionWindows).values({ stageId, fromDate, toDate, startTime, endTime, lenMinutes: len, skipWeekends, bookingOpen: false })
    .onConflictDoUpdate({ target: s.sessionWindows.stageId, set: { fromDate, toDate, startTime, endTime, lenMinutes: len, skipWeekends } });
  await db().delete(s.sessionSlots).where(and(eq(s.sessionSlots.stageId, stageId), sql`${s.sessionSlots.judgeId} is null`));
  const existing = await db().select({ startsAt: s.sessionSlots.startsAt }).from(s.sessionSlots).where(eq(s.sessionSlots.stageId, stageId));
  const have = new Set(existing.map(x => x.startsAt.toISOString()));
  const made = expandSlots(fromDate, toDate, startTime, endTime, len, skipWeekends).filter(x => !have.has(x.start.toISOString()));
  if (made.length) await db().insert(s.sessionSlots).values(made.map(x => ({ id: nid('sl'), stageId, startsAt: x.start, endsAt: x.end })));
  await audit(u.id, 'Saved booking window', await stageName(stageId), `${fromDate} to ${toDate}, ${startTime} to ${endTime}, ${len} min each, ${made.length} new slots`, eventId);
  refresh(eventId, '/sessions');
  return { ok: `Saved ${made.length} new slots.` };
}

export async function openBooking(f: FormData): Promise<void> {
  const eventId = str(f, 'eventId', 80), stageId = str(f, 'stageId', 80);
  const { u, org } = await ctx(eventId);
  if (!org) throw new Error('Only the organiser can open booking.');
  const opened = await db().update(s.sessionWindows).set({ bookingOpen: true, openedAt: new Date() })
    .where(and(eq(s.sessionWindows.stageId, stageId), eq(s.sessionWindows.bookingOpen, false))).returning({ stageId: s.sessionWindows.stageId });
  if (opened.length) { after(() => notifyBookingOpen(eventId, stageId)); await audit(u.id, 'Opened slot booking', await stageName(stageId), '', eventId); }   // a second click does nothing
  refresh(eventId, '/sessions');
}

export async function bookSlot(f: FormData): Promise<void> {
  const eventId = str(f, 'eventId', 80), slotId = str(f, 'slotId', 80);
  const { u, roles, org } = await ctx(eventId);
  if (!org && !(u.role === 'judge' && roles.includes('judge'))) throw new Error('Only a judge of this event can book a slot.');
  const [slot] = await db().select().from(s.sessionSlots).where(eq(s.sessionSlots.id, slotId)).limit(1);
  if (!slot || slot.judgeId) return;
  const win = await db().select({ open: s.sessionWindows.bookingOpen }).from(s.sessionWindows).where(eq(s.sessionWindows.stageId, slot.stageId)).limit(1);
  if (!org && !win[0]?.open) return;
  const booked = await db().update(s.sessionSlots).set({ judgeId: u.id }).where(and(eq(s.sessionSlots.id, slotId), sql`${s.sessionSlots.judgeId} is null`)).returning({ id: s.sessionSlots.id });
  if (booked.length) await audit(u.id, 'Booked slot', fmt(slot.startsAt), `${u.name} took this slot`, eventId);
  refresh(eventId, '/sessions');
}

export async function unbookSlot(f: FormData): Promise<void> {
  const eventId = str(f, 'eventId', 80), slotId = str(f, 'slotId', 80);
  const { u, org } = await ctx(eventId);
  const [slot] = await db().select().from(s.sessionSlots).where(eq(s.sessionSlots.id, slotId)).limit(1);
  if (!slot || slot.teamId) return;
  if (!org && slot.judgeId !== u.id) return;
  await db().update(s.sessionSlots).set({ judgeId: null }).where(eq(s.sessionSlots.id, slotId));
  await audit(u.id, 'Released slot', fmt(slot.startsAt), `${slot.judgeId ? await userName(slot.judgeId) : 'The judge'} gave this slot back`, eventId);
  refresh(eventId, '/sessions');
}

export async function assignSlotTeam(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80), slotId = str(f, 'slotId', 80), teamId = str(f, 'teamId', 80);
  const { u, org } = await ctx(eventId);
  if (!org) return { error: 'Only the organiser assigns a team to a slot.' };
  const [slot] = await db().select().from(s.sessionSlots).where(eq(s.sessionSlots.id, slotId)).limit(1);
  if (!slot || !slot.judgeId) return { error: 'Give the slot to a booked judge first.' };
  if (teamId) {
    const [t] = await db().select({ id: s.teams.id }).from(s.teams).where(and(eq(s.teams.id, teamId), eq(s.teams.eventId, eventId))).limit(1);
    if (!t) return { error: 'That team is not part of this event.' };
  }
  const changed = (teamId || null) !== (slot.teamId ?? null);
  // A different team (or none) gets a different meeting: the old team's link must stop working
  if (changed && slot.graphEventId) await dropMeeting(slot.graphEventId);
  await db().update(s.sessionSlots).set({ teamId: teamId || null, ...(changed ? { meetUrl: null, graphEventId: null } : {}) }).where(eq(s.sessionSlots.id, slotId));
  if (changed) await audit(u.id, teamId ? 'Assigned team to slot' : 'Removed team from slot', await teamLabel(teamId || slot.teamId!), `${fmt(slot.startsAt)}, judge ${await userName(slot.judgeId)}`, eventId);
  let note = 'Slot updated.';
  if (teamId) {
    await db().insert(s.judgeAssignments).values({ stageId: slot.stageId, teamId, judgeId: slot.judgeId }).onConflictDoUpdate({
      target: [s.judgeAssignments.stageId, s.judgeAssignments.teamId], set: { judgeId: slot.judgeId },
    });
    if (changed) {
      // The link is made now, so the team can open it as soon as the slot is theirs
      const m = await ensureMeeting(slotId);
      if (m.ok) note = 'Team assigned. The Teams link is ready; the team and the judge were emailed it.';
      else {
        after(() => notifySlotAssigned(eventId, slotId));   // at least tell them the time
        note = `Team assigned, but the Teams link could not be created yet: ${m.skipped ? 'Microsoft Teams is not set up.' : m.error} It is retried each morning, or press Create Teams meeting.`;
      }
    }
  }
  refresh(eventId, '/sessions');
  return { ok: note };
}

export async function createMeetForSlot(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80), slotId = str(f, 'slotId', 80);
  const { org } = await ctx(eventId);
  if (!org) return { error: 'Only the organiser creates the Teams meeting.' };
  const r = await ensureMeeting(slotId);   // the same routine that runs when a team is assigned
  refresh(eventId, '/sessions');
  if (!r.ok) return { error: r.skipped ? 'Microsoft Teams is not set up yet, so no meeting was created. An admin can check Admin → Integrations.' : `Microsoft Teams: ${r.error}` };
  return { ok: r.created ? 'Teams meeting created. The team and the judge get the join link by email.' : 'This slot already has its Teams meeting.' };
}

// Organiser: copy the Teams recording of a finished session into S3 now (the daily cron also does this)
export async function fetchRecording(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80), slotId = str(f, 'slotId', 80);
  const { org } = await ctx(eventId);
  if (!org) return { error: 'Only the organiser fetches recordings.' };
  const [slot] = await db().select({ stageId: s.sessionSlots.stageId }).from(s.sessionSlots).where(eq(s.sessionSlots.id, slotId)).limit(1);
  const stage = slot && (await stagesOf(eventId)).find(st => st.id === slot.stageId);
  if (!stage) return { error: 'Slot not found in this event.' };
  const { fetchRecordingForSlot } = await import('@/lib/recordings');
  const r = await fetchRecordingForSlot(slotId);
  refresh(eventId, '/sessions');
  if (!r.ok) return { error: r.error };
  return { ok: r.status === 'not_ready' ? 'Teams has not published the recording yet. Try again later; the daily job also checks.' : 'Recording saved.' };
}

export async function setRecording(f: FormData): Promise<void> {
  const eventId = str(f, 'eventId', 80), slotId = str(f, 'slotId', 80);
  const { u, org } = await ctx(eventId);
  if (!org) return;
  const recordingUrl = str(f, 'recordingUrl', 500) || null;
  await db().update(s.sessionSlots).set({ recordingUrl }).where(eq(s.sessionSlots.id, slotId));
  await audit(u.id, recordingUrl ? 'Set recording link' : 'Cleared recording link', slotId, recordingUrl ?? '', eventId);
  refresh(eventId, '/sessions');
}

/* ---------- messages / announcements / venues / prizes / surveys ---------- */
export async function startThread(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80), subject = str(f, 'subject', 160), body = str(f, 'body', 2000);
  const { u } = await ctx(eventId);
  if (!subject || !body) return { error: 'Enter a subject and a message.' };
  const id = nid('th');
  await db().insert(s.messageThreads).values({ id, eventId, userId: u.id, subject });
  await db().insert(s.messagePosts).values({ id: nid('mp'), threadId: id, byId: u.id, body });
  refresh(eventId, '/messages');
  return { ok: 'Message sent.' };
}

export async function replyThread(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80), threadId = str(f, 'threadId', 80), body = str(f, 'body', 2000);
  const { u, org } = await ctx(eventId);
  if (!body) return { error: 'Write a reply.' };
  const [th] = await db().select().from(s.messageThreads).where(eq(s.messageThreads.id, threadId)).limit(1);
  if (!th || th.eventId !== eventId) return { error: 'Thread not found.' };
  if (!org && th.userId !== u.id) return { error: 'This thread is not yours.' };
  await db().insert(s.messagePosts).values({ id: nid('mp'), threadId, byId: u.id, body });
  refresh(eventId, '/messages');
  return { ok: 'Reply sent.' };
}

export async function postAnnouncement(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80), title = str(f, 'title', 160), body = str(f, 'body', 4000);
  const { u, org } = await ctx(eventId);
  if (!org) return { error: 'Only the organiser can post an announcement.' };
  if (!title || !body) return { error: 'Enter a title and the announcement.' };
  await db().insert(s.announcements).values({ id: nid('an'), eventId, title, body, byId: u.id });
  await audit(u.id, 'Posted announcement', title, '', eventId);
  refresh(eventId, '/announce');
  return { ok: 'Posted.' };
}

export async function saveVenue(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80);
  const { u, org, roles } = await ctx(eventId);
  if (!org && !roles.includes('faculty')) return { error: 'Faculty or the organiser add venues.' };
  const label = str(f, 'label', 80), address = str(f, 'address', 300), maps = str(f, 'maps', 400);
  if (!label || !address) return { error: 'Enter a label and an address.' };
  if (maps && !MAPS_OK(maps)) return { error: 'Paste a Google Maps link, or leave it empty.' };
  await db().insert(s.venues).values({ id: nid('vn'), eventId, label, address, maps: maps || null, byId: u.id });
  await audit(u.id, 'Added venue', label, address, eventId);
  refresh(eventId, '/venues');
  return { ok: 'Venue added.' };
}

export async function deleteVenue(f: FormData): Promise<void> {
  const eventId = str(f, 'eventId', 80), venueId = str(f, 'venueId', 80);
  const { u, org, roles } = await ctx(eventId);
  if (!org && !roles.includes('faculty')) return;
  const [v] = await db().select({ label: s.venues.label }).from(s.venues).where(and(eq(s.venues.id, venueId), eq(s.venues.eventId, eventId), isNull(s.venues.deletedAt))).limit(1);
  if (!v) return;
  // Only marked as removed, so Restore can bring it back
  await db().update(s.venues).set({ deletedAt: new Date(), deletedBy: u.id }).where(eq(s.venues.id, venueId));
  await audit(u.id, 'Removed venue', v.label, '', eventId);
  refresh(eventId, '/venues');
}

export async function restoreVenue(f: FormData): Promise<void> {
  const eventId = str(f, 'eventId', 80), venueId = str(f, 'venueId', 80);
  const { u, org, roles } = await ctx(eventId);
  if (!org && !roles.includes('faculty')) return;
  const [v] = await db().select({ label: s.venues.label }).from(s.venues).where(and(eq(s.venues.id, venueId), eq(s.venues.eventId, eventId), isNotNull(s.venues.deletedAt))).limit(1);
  if (!v) return;
  await db().update(s.venues).set({ deletedAt: null, deletedBy: null }).where(eq(s.venues.id, venueId));
  await audit(u.id, 'Restored venue', v.label, '', eventId);
  refresh(eventId, '/venues');
}

export async function savePrizes(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80);
  const { u, org } = await ctx(eventId);
  if (!org) return { error: 'Only the organiser sets prizes.' };
  const n = (k: string) => Math.max(0, Number(str(f, k, 8)) || 0);
  await db().update(s.events).set({
    prizeEnabled: f.get('prizeEnabled') === 'on', prizeWinner: n('prizeWinner'), prizeRunnerUp: n('prizeRunnerUp'), prizeFinalist: n('prizeFinalist'),
  }).where(eq(s.events.id, eventId));
  await audit(u.id, 'Saved prizes', 'Cash prizes', f.get('prizeEnabled') === 'on' ? `Winner ${n('prizeWinner')}, runner-up ${n('prizeRunnerUp')}, finalist ${n('prizeFinalist')}` : 'Switched off', eventId);
  refresh(eventId, '/prizes');
  return { ok: 'Prizes saved.' };
}

export async function savePayout(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80), teamId = str(f, 'teamId', 80), gpay = str(f, 'gpay', 20), holder = str(f, 'holder', 80);
  const { u, event: e } = await ctx(eventId);
  if (e.status !== 'disclosed') return { error: 'Payout details are collected after results are disclosed.' };
  const team = await myTeam(eventId, u.id);
  if (!team || team.id !== teamId || team.leadId !== u.id) return { error: 'Only the team lead can provide the payout number.' };
  if (!/^\d{10}$/.test(gpay)) return { error: 'Enter a 10-digit Google Pay / UPI mobile number.' };
  await db().update(s.payouts).set({ status: 'provided', gpay, holder: holder || u.name, byId: u.id, at: new Date() }).where(and(eq(s.payouts.eventId, eventId), eq(s.payouts.teamId, teamId)));
  await audit(u.id, 'Payout details provided', team.name, 'The team lead gave a payout number (not shown here)', eventId);
  refresh(eventId, '/prizes');
  return { ok: 'Saved.' };
}

export async function saveSurvey(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80);
  const { u, org } = await ctx(eventId);
  if (!org) return { error: 'Only the organiser creates the survey.' };
  const title = str(f, 'title', 160), body = str(f, 'body', 2000);
  if (!title) return { error: 'Enter a title.' };
  await db().insert(s.surveys).values({ id: nid('sv'), eventId, title, body: body || null, open: true });
  await audit(u.id, 'Opened survey', title, '', eventId);
  refresh(eventId, '/surveys');
  return { ok: 'Survey opened.' };
}

export async function respondSurvey(_: State, f: FormData): Promise<State> {
  const eventId = str(f, 'eventId', 80), surveyId = str(f, 'surveyId', 80);
  const { u } = await ctx(eventId);
  const rating = Number(str(f, 'rating', 2)), comment = str(f, 'comment', 1000);
  if (!(rating >= 1 && rating <= 5)) return { error: 'Choose a rating from 1 to 5.' };
  await db().insert(s.surveyResponses).values({ surveyId, userId: u.id, rating, comment: comment || null })
    .onConflictDoUpdate({ target: [s.surveyResponses.surveyId, s.surveyResponses.userId], set: { rating, comment: comment || null } });
  refresh(eventId, '/surveys');
  return { ok: 'Thank you.' };
}

export async function markRead(): Promise<void> {
  const u = await currentUser();
  if (!u) return;
  await db().update(s.notifications).set({ read: true }).where(eq(s.notifications.userId, u.id));
  revalidatePath('/inbox');
}

export async function saveCollege(_: State, f: FormData): Promise<State> {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { can } = await import('@/lib/permissions');
  if (!can(u, 'system.settings') && !can(u, 'users.manage')) return { error: 'You cannot manage colleges.' };
  const id = str(f, 'id', 80) || nid('c');
  const name = str(f, 'name', 160);
  if (!name) return { error: 'Enter the college name.' };
  const row = {
    name, shortName: str(f, 'shortName', 20) || null, address: str(f, 'address', 300) || null, city: str(f, 'city', 80) || null,
    state: str(f, 'state', 80) || null, pin: str(f, 'pin', 12) || null, maps: str(f, 'maps', 400) || null, guides: str(f, 'guides', 2000) || null,
  };
  const [existing] = await db().select({ id: s.colleges.id }).from(s.colleges).where(eq(s.colleges.id, id)).limit(1);
  if (existing) await db().update(s.colleges).set(row).where(eq(s.colleges.id, id));
  else await db().insert(s.colleges).values({ id, ...row, joinCode: newJoinCode(), joinExpiresAt: newJoinExpiry() });
  await recordAudit({ actorId: u.id, action: existing ? 'Edited college' : 'Added college', object: name, note: [row.city, row.state].filter(Boolean).join(', ') });
  revalidatePath('/admin/colleges');
  return { ok: 'College saved.' };
}

export async function verifyCollege(f: FormData): Promise<void> {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (u.role !== 'faculty' && !canManageEvents(u)) return;
  const id = str(f, 'id', 80);
  await db().update(s.colleges).set({ verifiedBy: u.id, verifiedAt: new Date() }).where(eq(s.colleges.id, id));
  const [col] = await db().select({ name: s.colleges.name }).from(s.colleges).where(eq(s.colleges.id, id)).limit(1);
  await recordAudit({ actorId: u.id, action: 'Verified college address', object: col?.name ?? id });
  revalidatePath('/admin/colleges');
  revalidatePath('/colleges');
}

export async function saveIntegrations(f: FormData): Promise<void> {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { can } = await import('@/lib/permissions');
  if (!can(u, 'system.settings')) return;
  const { setSetting } = await import('@/lib/settings');
  const keys = ['ph_sso', 'ph_profile', 'ph_deeplink', 'ph_results', 'ai_assist'] as const;
  for (const k of keys) await setSetting(k, f.get(k) === 'on' ? 'true' : 'false', u.id);
  await recordAudit({ actorId: u.id, action: 'Changed integration settings', object: 'Integrations', note: keys.map(k => `${k} ${f.get(k) === 'on' ? 'on' : 'off'}`).join(', ') });
  revalidatePath('/admin/integrations');
}

// Admin → Integrations: live Microsoft Teams check (token + organiser calendar). Shows the plain-language reason on failure.
export async function testTeamsConnection(_: State, _f: FormData): Promise<State> {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { can } = await import('@/lib/permissions');
  if (!can(u, 'system.settings')) return { error: 'You cannot change integrations.' };
  const r = await checkTeamsConnection();
  await db().insert(s.auditLog).values({ id: nid('a'), actorId: u.id, action: r.ok ? 'Teams connection OK' : 'Teams connection failed', object: 'Microsoft Teams', note: r.ok ? r.organizer : `${r.step}: ${r.error}`.slice(0, 500) });
  if (r.ok) return { ok: `Connected. A test meeting was created for ${r.organizer} and deleted again.` };
  const step = { config: 'Settings missing', token: 'Sign-in to Microsoft failed', meeting: 'Signed in, but a test meeting could not be created' }[r.step];
  return { error: `${step}. ${r.error}` };
}

// Organiser or admin confirms that a faculty member belongs to the college on their account
export async function setAffiliation(f: FormData): Promise<void> {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { can } = await import('@/lib/permissions');
  if (!can(u, 'users.manage')) return;
  const userId = str(f, 'userId', 80), verify = str(f, 'verify', 5) === 'yes';
  const [t] = await db().select({ id: s.users.id, name: s.users.name, role: s.users.role, college: s.users.college }).from(s.users).where(eq(s.users.id, userId)).limit(1);
  if (!t || t.role !== 'faculty' || !t.college) return;
  await db().update(s.users).set(verify ? { affiliationVerifiedAt: new Date(), affiliationVerifiedBy: u.id } : { affiliationVerifiedAt: null, affiliationVerifiedBy: null }).where(eq(s.users.id, userId));
  await db().insert(s.auditLog).values({ id: nid('a'), actorId: u.id, action: verify ? 'Verified faculty affiliation' : 'Removed faculty verification', object: t.name, note: t.college });
  revalidatePath('/admin/users');
  revalidatePath('/colleges');
}
