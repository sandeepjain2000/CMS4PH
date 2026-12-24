'use server';
/* Create and edit events and stages, and move an event through its lifecycle.
   Only roles with 'events.manage' (the organiser) can do any of this. */
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, ne, notInArray, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { SESSION_KINDS, type Event, type EventStatus, type SessionKind } from '@/db/schema';
import { currentUser } from '@/lib/session';
import { notifyEventCreated, notifyResultsDisclosed, notifyStageAdded, notifyStatusChanged } from '@/lib/notify';
import { canManageEvents, checkStageOrder, fromInputIST, isDate, isEditable, NEXT_STEP, stageState, STATUS_LABEL, type Errors } from '@/lib/events';

export type EventFormState = { error?: string; fieldErrors?: Errors; values?: Record<string, string | string[]> };

const str = (f: FormData, k: string, max = 2000) => String(f.get(k) ?? '').trim().slice(0, max);
const on = (f: FormData, k: string) => f.get(k) === 'on' || f.get(k) === 'true';
const int = (v: string) => (/^\d{1,6}$/.test(v) ? Number(v) : NaN);
const newId = (p: string) => `${p}-${randomUUID()}`;
const audit = (actorId: string, action: string, object: string, note: string, eventId: string) =>
  db().insert(s.auditLog).values({ id: newId('a'), actorId, action, object, note, eventId });

async function organiser() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!canManageEvents(u)) throw new Error('Only the organiser can change events.');
  return u;
}
async function loadEvent(id: string) {
  const [e] = await db().select().from(s.events).where(eq(s.events.id, id)).limit(1);
  return e ?? null;
}
const done = (id: string) => { revalidatePath('/events', 'layout'); revalidatePath('/'); redirect(`/events/${id}`); };

/* ================= Event details ================= */
export async function saveEvent(_: EventFormState, f: FormData): Promise<EventFormState> {
  const u = await organiser();
  const id = str(f, 'id', 100);
  const existing = id ? await loadEvent(id) : null;
  if (id && !existing) return { error: 'This event no longer exists.' };
  if (existing && !isEditable(existing)) return { error: `The event is ${STATUS_LABEL[existing.status].toLowerCase()}, so its details can no longer change.` };

  const v = {
    name: str(f, 'name', 120), description: str(f, 'description'), mode: str(f, 'mode') === 'individual' ? 'individual' as const : 'team' as const,
    // Keep enough digits to reject values above 999999 (do not slice to 6 before validating).
    capacity: str(f, 'capacity', 12), teamMin: str(f, 'teamMin', 6), teamMax: str(f, 'teamMax', 6), judgesNeeded: str(f, 'judgesNeeded', 6),
    startsOn: str(f, 'startsOn', 10), endsOn: str(f, 'endsOn', 10), sponsor: str(f, 'sponsor', 120), rules: str(f, 'rules', 5000),
    contactName: str(f, 'contactName', 120), contactEmail: str(f, 'contactEmail', 160), contactPhone: str(f, 'contactPhone', 40), contactHours: str(f, 'contactHours', 120),
  };
  const selfRegistration = on(f, 'selfRegistration');
  const faculty = [...new Set(f.getAll('faculty').map(String))];
  const judges = [...new Set(f.getAll('judges').map(String))], sponsors = [...new Set(f.getAll('sponsors').map(String))];
  const values = { ...v, selfRegistration: selfRegistration ? 'on' : '', faculty, judges, sponsors };

  // Mode is locked once students have joined
  const [{ n: joined }] = existing ? await db().select({ n: sql<number>`count(*)::int` }).from(s.eventMembers).where(and(eq(s.eventMembers.eventId, existing.id), eq(s.eventMembers.role, 'participant'))) : [{ n: 0 }];
  const mode = existing && joined > 0 ? existing.mode : v.mode;

  const fe: Errors = {};
  if (v.name.length < 3) fe.name = 'Enter an event name of at least 3 characters.';
  else {
    const [dup] = await db().select({ id: s.events.id }).from(s.events).where(and(eq(sql`lower(${s.events.name})`, v.name.toLowerCase()), existing ? ne(s.events.id, existing.id) : undefined)).limit(1);
    if (dup) fe.name = 'An event with this name already exists.';
  }
  const capacity = int(v.capacity), teamMin = mode === 'individual' ? 1 : int(v.teamMin), teamMax = mode === 'individual' ? 1 : int(v.teamMax), judgesNeeded = int(v.judgesNeeded);
  if (!/^\d+$/.test(v.capacity) || !(capacity >= 1 && capacity <= 999999)) fe.capacity = 'Enter a whole number from 1 to 999999.';
  if (mode === 'team') {
    if (!(teamMin >= 1)) fe.teamMin = 'Enter a number of 1 or more.';
    if (!(teamMax >= 1)) fe.teamMax = 'Enter a number of 1 or more.';
    else if (teamMin >= 1 && teamMax < teamMin) fe.teamMax = 'The maximum must be at least the minimum.';
  }
  if (!(judgesNeeded >= 1 && judgesNeeded <= 20)) fe.judgesNeeded = 'Enter a number from 1 to 20.';
  if (!isDate(v.startsOn)) fe.startsOn = 'Pick a start date.';
  if (!isDate(v.endsOn)) fe.endsOn = 'Pick an end date.';
  else if (isDate(v.startsOn) && v.endsOn < v.startsOn) fe.endsOn = 'The end date must be on or after the start date.';
  if (v.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.contactEmail)) fe.contactEmail = 'Enter a valid email address, or leave it empty.';
  const validFaculty = faculty.length ? await db().select({ id: s.users.id }).from(s.users).where(and(eq(s.users.role, 'faculty'), inArray(s.users.id, faculty))) : [];
  if (validFaculty.length !== faculty.length) fe.faculty = 'Choose faculty from the list.';
  const validJudges = judges.length ? await db().select({ id: s.users.id }).from(s.users).where(and(eq(s.users.role, 'judge'), inArray(s.users.id, judges))) : [];
  if (validJudges.length !== judges.length) fe.judges = 'Choose judges from the list.';
  const validSponsors = sponsors.length ? await db().select({ id: s.users.id }).from(s.users).where(and(eq(s.users.role, 'sponsor'), inArray(s.users.id, sponsors))) : [];
  if (validSponsors.length !== sponsors.length) fe.sponsors = 'Choose sponsor accounts from the list.';
  if (Object.keys(fe).length) return { fieldErrors: fe, values };

  const row = {
    name: v.name, description: v.description || null, mode, capacity, teamMin, teamMax, judgesNeeded, startsOn: v.startsOn, endsOn: v.endsOn,
    sponsor: v.sponsor || null, selfRegistration, rules: v.rules || null, contactName: v.contactName || null, contactEmail: v.contactEmail || null,
    contactPhone: v.contactPhone || null, contactHours: v.contactHours || null,
  };
  const eventId = existing ? existing.id : newId('ev');
  // Faculty guides, judges and sponsor accounts are event members; the form holds the full list for each role
  const sync = (role: 'faculty' | 'judge' | 'sponsor', ids: string[]) => [
    db().delete(s.eventMembers).where(and(eq(s.eventMembers.eventId, eventId), eq(s.eventMembers.role, role), ids.length ? notInArray(s.eventMembers.userId, ids) : undefined)),
    ...(ids.length ? [db().insert(s.eventMembers).values(ids.map(userId => ({ eventId, userId, role }))).onConflictDoNothing()] : []),
  ];
  const syncFaculty = [...sync('faculty', faculty), ...sync('judge', judges), ...sync('sponsor', sponsors)];
  if (existing) {
    await db().batch([db().update(s.events).set({ ...row, updatedAt: new Date() }).where(eq(s.events.id, eventId)), ...syncFaculty, audit(u.id, 'Edited event', v.name, '', eventId)]);
  } else {
    await db().batch([
      db().insert(s.events).values({ id: eventId, ...row, status: 'draft', organiserId: u.id }),
      db().insert(s.eventStatusLog).values({ id: newId('sl'), eventId, fromStatus: null, toStatus: 'draft', byId: u.id, note: 'Created' }),
      ...syncFaculty, audit(u.id, 'Created event', v.name, 'Draft', eventId),
    ]);
    after(() => notifyEventCreated(eventId, u.id)); // email after the page has responded
  }
  done(eventId);
  return {};
}

/* ================= Stages ================= */
export async function saveStage(_: EventFormState, f: FormData): Promise<EventFormState> {
  const u = await organiser();
  const eventId = str(f, 'eventId', 100), stageId = str(f, 'stageId', 100);
  const e = await loadEvent(eventId);
  if (!e) return { error: 'This event no longer exists.' };
  if (!isEditable(e)) return { error: `The event is ${STATUS_LABEL[e.status].toLowerCase()}, so its stages can no longer change.` };
  const all = await db().select().from(s.stages).where(and(eq(s.stages.eventId, eventId), isNull(s.stages.deletedAt))).orderBy(asc(s.stages.seq));
  const current = stageId ? all.find(x => x.id === stageId) : undefined;
  if (stageId && !current) return { error: 'This stage no longer exists.' };

  const sessions = (SESSION_KINDS as readonly string[]).includes(str(f, 'sessions')) ? str(f, 'sessions') as SessionKind : 'none';
  const v = { name: str(f, 'name', 120), opens: str(f, 'opens', 16), deadline: str(f, 'deadline', 16), uploadNames: str(f, 'uploadNames', 300), instructions: str(f, 'instructions', 3000) };
  const flags = { teamSubmits: on(f, 'teamSubmits'), acceptsFiles: on(f, 'acceptsFiles'), acceptsLinks: on(f, 'acceptsLinks'), acceptsText: on(f, 'acceptsText'), qa: on(f, 'qa'), goNoGo: on(f, 'goNoGo') };
  const values = { ...v, sessions, ...Object.fromEntries(Object.entries(flags).map(([k, b]) => [k, b ? 'on' : ''])) };

  // A stage that has already opened keeps its opening time
  const started = !!current && stageState(current) !== 'upcoming';
  const fe: Errors = {};
  if (v.name.length < 3) fe.name = 'Enter a stage name of at least 3 characters.';
  const opens = started ? current!.opensAt : fromInputIST(v.opens), deadline = fromInputIST(v.deadline);
  if (!opens) fe.opens = 'Pick when the stage opens.';
  if (!deadline) fe.deadline = 'Pick a deadline.';
  else if (opens && deadline <= opens) fe.deadline = 'The deadline must be after the opening time.';
  if (flags.teamSubmits && !flags.acceptsFiles && !flags.acceptsLinks && !flags.acceptsText) fe.accepts = 'Choose at least one thing teams can submit.';
  if (opens && deadline && !fe.deadline) {
    const others = all.filter(x => x.id !== stageId), seq = current ? current.seq : (all.at(-1)?.seq ?? 0) + 1;
    Object.assign(fe, checkStageOrder(opens, deadline, others.filter(x => x.seq < seq).at(-1), others.find(x => x.seq > seq)));
  }
  if (Object.keys(fe).length) return { fieldErrors: fe, values };

  const row = { name: v.name, opensAt: opens!, deadlineAt: deadline!, ...flags, sessions, uploadNames: v.uploadNames || null, instructions: v.instructions || null };
  if (current) {
    await db().batch([db().update(s.stages).set(row).where(eq(s.stages.id, current.id)), audit(u.id, 'Edited stage', `${current.seq} · ${v.name}`, '', eventId)]);
  } else {
    const seq = (all.at(-1)?.seq ?? 0) + 1, newStageId = newId('st');
    await db().batch([db().insert(s.stages).values({ id: newStageId, eventId, seq, ...row }), audit(u.id, 'Added stage', `${seq} · ${v.name}`, '', eventId)]);
    after(() => notifyStageAdded(eventId, newStageId, u.id));
  }
  done(eventId);
  return {};
}

// Delete a stage that has not opened yet (or any stage while the event is a draft). Later stages move up one place.
// The stage is only marked deleted, so "Restore" on the event page can bring it back in its old place.
export async function deleteStage(_: EventFormState, f: FormData): Promise<EventFormState> {
  const u = await organiser();
  const [st] = await db().select().from(s.stages).where(and(eq(s.stages.id, str(f, 'stageId', 100)), isNull(s.stages.deletedAt))).limit(1);
  if (!st) return { error: 'This stage was already deleted.' };
  const e = (await loadEvent(st.eventId))!;
  if (e.status !== 'draft' && stageState(st) !== 'upcoming') return { error: 'This stage has already opened, so it can no longer be deleted.' };
  if (!isEditable(e)) return { error: 'The event is closed, so its stages can no longer change.' };
  const later = await db().select({ id: s.stages.id, seq: s.stages.seq }).from(s.stages).where(and(eq(s.stages.eventId, e.id), isNull(s.stages.deletedAt), gt(s.stages.seq, st.seq))).orderBy(asc(s.stages.seq));
  // Renumber from the lowest up, so each stage moves into the place just freed
  await db().batch([
    db().update(s.stages).set({ deletedAt: new Date(), deletedSeq: st.seq, deletedBy: u.id }).where(eq(s.stages.id, st.id)),
    ...later.map(x => db().update(s.stages).set({ seq: x.seq - 1 }).where(eq(s.stages.id, x.id))),
    audit(u.id, 'Deleted stage', `${st.seq} · ${st.name}`, later.length ? `${later.length} later stage(s) moved up` : '', e.id),
  ]);
  done(e.id);
  return {};
}

// Undo a stage deletion: the stage returns to its old place and the stages after it move down one
export async function restoreStage(f: FormData): Promise<void> {
  const u = await organiser();
  const [st] = await db().select().from(s.stages).where(and(eq(s.stages.id, str(f, 'stageId', 100)), isNotNull(s.stages.deletedAt))).limit(1);
  if (!st) return;
  const e = await loadEvent(st.eventId);
  if (!e || !isEditable(e)) return;
  const active = await db().select({ id: s.stages.id, seq: s.stages.seq }).from(s.stages).where(and(eq(s.stages.eventId, e.id), isNull(s.stages.deletedAt))).orderBy(desc(s.stages.seq));
  const at = Math.min(st.deletedSeq ?? active.length + 1, (active[0]?.seq ?? 0) + 1);
  // Highest first, so no two stages share a number while they move
  await db().batch([
    audit(u.id, 'Restored stage', `${at} · ${st.name}`, '', e.id),
    ...active.filter(x => x.seq >= at).map(x => db().update(s.stages).set({ seq: x.seq + 1 }).where(eq(s.stages.id, x.id))),
    db().update(s.stages).set({ seq: at, deletedAt: null, deletedSeq: null, deletedBy: null }).where(eq(s.stages.id, st.id)),
  ]);
  revalidatePath(`/events/${e.id}`);
}

/* ================= Archive ================= */
// An event that is finished (or was never used) can be put away. It leaves every list until it is restored.
const ARCHIVABLE: EventStatus[] = ['draft', 'evaluation_closed', 'disclosed'];
export async function archiveEvent(f: FormData): Promise<void> {
  const u = await organiser();
  const e = await loadEvent(str(f, 'eventId', 100));
  if (!e || e.archivedAt || !ARCHIVABLE.includes(e.status)) return;
  await db().batch([
    db().update(s.events).set({ archivedAt: new Date(), archivedBy: u.id }).where(eq(s.events.id, e.id)),
    audit(u.id, 'Archived event', e.name, STATUS_LABEL[e.status], e.id),
  ]);
  revalidatePath('/events', 'layout'); revalidatePath('/');
  redirect('/events?status=archived');
}

export async function restoreEvent(f: FormData): Promise<void> {
  const u = await organiser();
  const e = await loadEvent(str(f, 'eventId', 100));
  if (!e || !e.archivedAt) return;
  await db().batch([
    db().update(s.events).set({ archivedAt: null, archivedBy: null }).where(eq(s.events.id, e.id)),
    audit(u.id, 'Restored event', e.name, 'Taken out of the archive', e.id),
  ]);
  revalidatePath('/events', 'layout'); revalidatePath('/');
  redirect(`/events/${e.id}`);
}

/* ================= Lifecycle ================= */
// Move the event one step forward. "from" guards against a double click or two organisers at once.
export async function advanceStatus(_: EventFormState, f: FormData): Promise<EventFormState> {
  const u = await organiser();
  const e = await loadEvent(str(f, 'eventId', 100));
  if (!e) return { error: 'This event no longer exists.' };
  const from = str(f, 'from') as EventStatus, step = NEXT_STEP[e.status], note = str(f, 'note', 500);
  if (e.status !== from || !step) return { error: `The event is already ${STATUS_LABEL[e.status].toLowerCase()}. Reload the page to see the latest.` };
  if (step.danger && str(f, 'confirm') !== 'yes') return { fieldErrors: { confirm: 'Tick the box to confirm.' } };
  const problems = await publishProblems(e, step.to);
  if (problems.length) return { error: problems.join(' ') };
  const res = await db().batch([
    db().update(s.events).set({ status: step.to, updatedAt: new Date() }).where(and(eq(s.events.id, e.id), eq(s.events.status, from))).returning({ id: s.events.id }),
    db().insert(s.eventStatusLog).values({ id: newId('sl'), eventId: e.id, fromStatus: from, toStatus: step.to, byId: u.id, note: note || null }),
    audit(u.id, step.action, e.name, note, e.id),
  ]);
  if (!res[0].length) return { error: 'Someone else changed the status at the same time. Reload the page.' };
  after(() => notifyStatusChanged(e.id, from, step.to, u.id, note));
  if (step.to === 'disclosed') after(() => notifyResultsDisclosed(e.id));   // participants, faculty, judges, sponsors
  done(e.id);
  return {};
}

async function publishProblems(e: Event, to: EventStatus): Promise<string[]> {
  if (to !== 'live') return [];
  const out: string[] = [];
  if (!e.startsOn || !e.endsOn) out.push('Set the start and end dates first.');
  const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(s.stages).where(and(eq(s.stages.eventId, e.id), isNull(s.stages.deletedAt)));
  if (!n) out.push('Add at least one stage before publishing.');
  return out;
}
