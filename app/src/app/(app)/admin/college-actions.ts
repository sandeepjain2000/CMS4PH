'use server';
/* Colleges: the list, one record per college, its registration link, and the emails to a college.
   Allowed for roles with 'users.manage' or 'system.settings' (organiser and super admin).

   Rules for a record:
   - The contact EMAIL is the identity of the record. It is set when the record is made and never changed.
   - The college name, the contact person and the address details can be edited.
   - If the email was wrong, a new record is made with the right email and the old one is DISABLED. A disabled record is kept
     (nothing is deleted) but cannot be used: its link stops working and it receives no emails. */
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import type { College } from '@/db/schema';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { recordAudit } from '@/lib/audit';
import { parseCsv } from '@/lib/csv';
import { isMailConfigured } from '@/lib/mail';
import { joinState, newJoinCode, newJoinExpiry } from '@/lib/college-join';
import { notifyCollegeLink, notifyCollegeList } from '@/lib/notify';
import { setSetting } from '@/lib/settings';
import { templateProblem } from '@/lib/college-mail';

export type CollegeState = { error?: string; ok?: string; skipped?: { row: number; who: string; why: string }[]; fieldErrors?: Record<string, string>; values?: Record<string, string> };

async function allowed() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'users.manage') && !can(u, 'system.settings')) throw new Error('You do not have permission to do this.');
  return u;
}
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const done = () => { revalidatePath('/admin/colleges'); };
const collegeById = async (id: string) => (await db().select().from(s.colleges).where(eq(s.colleges.id, id)).limit(1))[0] ?? null;
const collegeOf = (f: FormData) => collegeById(String(f.get('collegeId') ?? ''));
const nameKey = (n: string) => n.replace(/\s+/g, ' ').trim().toLowerCase();
const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const disabledMsg = (c: College) => `${c.name} is disabled${c.replacedBy ? ' (its email was replaced by a new record)' : ''}. A disabled record cannot be used.`;

const NAME_HEADERS = ['college', 'college name', 'name', 'institute', 'institution'];
const MAIL_HEADERS = ['email', 'email id', 'emailid', 'contact email', 'e-mail', 'email address'];
const PERSON_HEADERS = ['contact person', 'contact name', 'contact', 'person', 'contact person name'];

/* ---------- Upload a CSV ----------
   A row is ignored, without an error, when its email OR its college name is already in the list (the email counts even if the
   record is disabled, so a wrong email from an old list does not come back). Tomorrow's longer list can repeat today's rows.
   Only a new college needs a usable email; a row without a name or with a bad email is reported. */
export async function uploadColleges(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const file = f.get('file');
  let text = String(f.get('csv') ?? '');
  if (file instanceof File && file.size) {
    if (file.size > 1_000_000) return { error: 'The file is larger than 1 MB.' };
    text = await file.text();
  }
  if (!text.trim()) return { error: 'Choose a CSV file, or paste the rows.' };
  const rows = parseCsv(text);
  const head = (rows[0] ?? []).map(h => h.toLowerCase());
  const ni = head.findIndex(h => NAME_HEADERS.includes(h)), ei = head.findIndex(h => MAIL_HEADERS.includes(h)), pi = head.findIndex(h => PERSON_HEADERS.includes(h));
  if (ni < 0 || ei < 0) return { error: 'The first row must name the columns: college name, email (and, if you like, contact person).' };
  const body = rows.slice(1);
  if (!body.length) return { error: 'The file has a header row but no colleges.' };
  if (body.length > 500) return { error: `Upload at most 500 colleges at a time. This file has ${body.length}.` };

  const all = await db().select({ name: s.colleges.name, email: s.colleges.contactEmail, off: s.colleges.disabledAt }).from(s.colleges);
  const emails = new Set(all.filter(c => c.email).map(c => c.email!.toLowerCase())), names = new Set(all.filter(c => !c.off).map(c => nameKey(c.name)));
  const skipped: NonNullable<CollegeState['skipped']> = [];
  let ignored = 0;
  const inserts: (typeof s.colleges.$inferInsert)[] = [];
  body.forEach((r, i) => {
    const row = i + 2, name = (r[ni] ?? '').replace(/\s+/g, ' ').trim(), email = (r[ei] ?? '').trim().toLowerCase(), person = pi >= 0 ? (r[pi] ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    const bad = (why: string) => skipped.push({ row, who: name || email || '(empty)', why });
    if (name.length < 3) return bad('College name is missing.');
    if (names.has(nameKey(name)) || (email && emails.has(email))) { ignored++; return; }   // already there: ignore
    if (!EMAIL.test(email)) return bad('Email address is not valid.');
    names.add(nameKey(name)); emails.add(email);
    inserts.push({ id: `c-${randomUUID()}`, name: name.slice(0, 160), contactEmail: email, contactName: person || null, joinCode: newJoinCode(), joinExpiresAt: newJoinExpiry() });
  });
  for (let i = 0; i < inserts.length; i += 100) await db().insert(s.colleges).values(inserts.slice(i, i + 100));
  await recordAudit({ actorId: me.id, action: 'Uploaded colleges', object: `${inserts.length} added`, note: `${ignored} already in the list (ignored), ${skipped.length} row(s) skipped` });
  done();
  return { ok: `${inserts.length} college${inserts.length === 1 ? '' : 's'} added. ${ignored} already in the list, ignored.`, skipped };
}

/* ---------- Add, edit ---------- */
function readDetails(f: FormData) {
  const v = {
    name: str(f, 'name', 160), shortName: str(f, 'shortName', 20), contactName: str(f, 'contactName', 120), address: str(f, 'address', 300), city: str(f, 'city', 80),
    state: str(f, 'state', 80), pin: str(f, 'pin', 12), maps: str(f, 'maps', 400), guides: String(f.get('guides') ?? '').trim().slice(0, 2000),
  };
  const fe: Record<string, string> = {};
  if (v.name.length < 3) fe.name = 'Enter the college name (at least 3 characters).';
  if (v.maps && !/^https?:\/\//i.test(v.maps)) fe.maps = 'Paste a web address that starts with http:// or https://, or leave it empty.';
  return { v, fe };
}
const nameTaken = async (name: string, exceptId?: string) => {
  const rows = await db().select({ id: s.colleges.id }).from(s.colleges).where(and(sql`lower(${s.colleges.name}) = ${nameKey(name)}`, sql`${s.colleges.disabledAt} is null`, exceptId ? ne(s.colleges.id, exceptId) : undefined)).limit(1);
  return rows.length > 0;
};
const emailTaken = async (email: string) => (await db().select({ id: s.colleges.id }).from(s.colleges).where(and(sql`lower(${s.colleges.contactEmail}) = ${email}`, sql`${s.colleges.disabledAt} is null`)).limit(1)).length > 0;

export async function createCollege(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const { v, fe } = readDetails(f);
  const email = String(f.get('email') ?? '').trim().toLowerCase();
  if (!EMAIL.test(email)) fe.email = 'Enter a valid contact email. It cannot be changed later.';
  if (!fe.name && await nameTaken(v.name)) fe.name = 'A college with this name is already in the list.';
  if (!fe.email && await emailTaken(email)) fe.email = 'A college with this email is already in the list.';
  if (Object.keys(fe).length) return { fieldErrors: fe, values: { ...v, email } };
  try {
    await db().insert(s.colleges).values({
      id: `c-${randomUUID()}`, name: v.name, shortName: v.shortName || null, contactName: v.contactName || null, contactEmail: email, address: v.address || null,
      city: v.city || null, state: v.state || null, pin: v.pin || null, maps: v.maps || null, guides: v.guides || null, joinCode: newJoinCode(), joinExpiresAt: newJoinExpiry(),
    });
  } catch { return { error: 'This college or email was just added by someone else. Reload the list.', values: { ...v, email } }; }
  await recordAudit({ actorId: me.id, action: 'Added college', object: v.name, note: email });
  done();
  redirect('/admin/colleges');
}

export async function saveCollegeDetails(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
  if (c.disabledAt) return { error: disabledMsg(c) };
  const { v, fe } = readDetails(f);
  // A record made before emails became the identity may have none. It can be set once; after that it never changes.
  let email = c.contactEmail;
  if (!email) {
    const typed = String(f.get('email') ?? '').trim().toLowerCase();
    if (typed) {
      if (!EMAIL.test(typed)) fe.email = 'Enter a valid email address. It cannot be changed later.';
      else if (await emailTaken(typed)) fe.email = 'A college with this email is already in the list.';
      else email = typed;
    }
  }
  if (!fe.name && nameKey(v.name) !== nameKey(c.name) && await nameTaken(v.name, c.id)) fe.name = 'A college with this name is already in the list.';
  if (Object.keys(fe).length) return { fieldErrors: fe, values: { ...v, email: String(f.get('email') ?? '') } };
  const renamed = v.name !== c.name;
  const row = { name: v.name, shortName: v.shortName || null, contactName: v.contactName || null, address: v.address || null, city: v.city || null, state: v.state || null, pin: v.pin || null, maps: v.maps || null, guides: v.guides || null, contactEmail: email };
  try {
    // Students and faculty belong to a college by its name, so a rename moves them with it
    await db().batch([
      db().update(s.colleges).set(row).where(eq(s.colleges.id, c.id)),
      ...(renamed ? [db().update(s.users).set({ college: v.name }).where(eq(s.users.college, c.name))] : []),
    ]);
  } catch { return { error: 'The change could not be saved. The name or email may have just been taken. Reload and try again.', values: { ...v, email: email ?? '' } }; }
  await recordAudit({ actorId: me.id, action: 'Edited college', object: v.name, note: renamed ? `Renamed from ${c.name}` : [row.city, row.state].filter(Boolean).join(', ') });
  done(); revalidatePath(`/admin/colleges/${c.id}`);
  redirect(`/admin/colleges/${c.id}`);
}

/* ---------- Wrong email: new record, old one disabled ---------- */
export async function replaceEmail(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
  if (c.disabledAt) return { error: disabledMsg(c) };
  const email = String(f.get('newEmail') ?? '').trim().toLowerCase();
  const keep = { newEmail: String(f.get('newEmail') ?? '').trim() };
  if (!EMAIL.test(email)) return { fieldErrors: { newEmail: 'Enter a valid email address.' }, values: keep };
  if (email === (c.contactEmail ?? '').toLowerCase()) return { fieldErrors: { newEmail: 'This is the same email. Enter the correct one.' }, values: keep };
  if (await emailTaken(email)) return { fieldErrors: { newEmail: 'Another college already uses this email.' }, values: keep };
  if (f.get('confirm') !== 'on') return { fieldErrors: { confirm: 'Tick the box to confirm.' }, values: keep };
  const id = `c-${randomUUID()}`, now = new Date();
  try {
    await db().batch([
      // The old record goes first, so its name is free again for the new one
      db().update(s.colleges).set({ disabledAt: now, disabledBy: me.id, disabledReason: `Email replaced (was ${c.contactEmail ?? 'none'})`, replacedBy: id, joinEnabled: false }).where(eq(s.colleges.id, c.id)),
      db().insert(s.colleges).values({
        id, name: c.name, shortName: c.shortName, contactName: c.contactName, contactEmail: email, address: c.address, city: c.city, state: c.state, pin: c.pin, maps: c.maps,
        guides: c.guides, verifiedAt: c.verifiedAt, verifiedBy: c.verifiedBy, joinCode: newJoinCode(), joinExpiresAt: newJoinExpiry(),
      }),
    ]);
  } catch { return { error: 'The email could not be replaced. It may have just been taken. Reload and try again.', values: keep }; }
  await recordAudit({ actorId: me.id, action: 'Replaced college email', object: c.name, note: `${c.contactEmail ?? 'none'} -> ${email}. The old record is disabled.` });
  done();
  redirect(`/admin/colleges/${id}`);
}

export async function disableCollege(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
  if (c.disabledAt) return { ok: 'Already disabled.' };
  await db().update(s.colleges).set({ disabledAt: new Date(), disabledBy: me.id, disabledReason: 'Disabled by hand', joinEnabled: false }).where(eq(s.colleges.id, c.id));
  await recordAudit({ actorId: me.id, action: 'Disabled college', object: c.name, note: c.contactEmail ?? '' });
  done(); revalidatePath(`/admin/colleges/${c.id}`);
  return { ok: 'Disabled. Its link no longer works and it gets no emails. The record is kept.' };
}

// Bring a disabled record back, if its name and email are not used by an active record now
export async function enableCollege(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
  if (!c.disabledAt) return { ok: 'Already active.' };
  if (c.replacedBy) return { error: 'This record was replaced by a new one with the corrected email, so it stays disabled.' };
  if (await nameTaken(c.name)) return { error: 'An active college already has this name.' };
  if (c.contactEmail && await emailTaken(c.contactEmail.toLowerCase())) return { error: 'An active college already uses this email.' };
  await db().update(s.colleges).set({ disabledAt: null, disabledBy: null, disabledReason: null }).where(eq(s.colleges.id, c.id));
  await recordAudit({ actorId: me.id, action: 'Enabled college', object: c.name, note: c.contactEmail ?? '' });
  done(); revalidatePath(`/admin/colleges/${c.id}`);
  return { ok: 'Enabled. Switch its link on again if you need it.' };
}

/* ---------- Emails and link ---------- */
const mailProblem = () => (isMailConfigured() ? null : 'Email is not set up (ZeptoMail). Copy the link and send it yourself.');

export async function sendLink(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
  if (c.disabledAt) return { error: disabledMsg(c) };
  const p = mailProblem(); if (p) return { error: p };
  const r = await notifyCollegeLink(c.id, me.id);
  if (!r.ok) return { error: r.error };
  await recordAudit({ actorId: me.id, action: 'Sent registration link', object: c.name, note: `To ${r.to}${r.cc ? `, CC ${r.cc}` : ''}` });
  done();
  return { ok: `Sent to ${r.to}${r.cc ? `, copy to ${r.cc}` : ''}.` };
}

export async function sendList(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
  if (c.disabledAt) return { error: disabledMsg(c) };
  const p = mailProblem(); if (p) return { error: p };
  const r = await notifyCollegeList(c.id, me.id);
  if (!r.ok) return { error: r.error };
  await recordAudit({ actorId: me.id, action: 'Sent student list to college', object: c.name, note: `To ${r.to}${r.cc ? `, CC ${r.cc}` : ''}` });
  done();
  return { ok: `Student list sent to ${r.to}${r.cc ? `, copy to ${r.cc}` : ''}.` };
}

// Send the link to every active college that has a contact email and an active link
export async function sendAllLinks(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  if (f.get('confirm') !== 'on') return { error: 'Tick the box to confirm.' };
  const p = mailProblem(); if (p) return { error: p };
  const all = await db().select().from(s.colleges);
  const todo = all.filter(c => !c.disabledAt && c.contactEmail && c.joinCode && joinState(c) === 'ok');
  let sent = 0; const failed: string[] = [];
  for (let i = 0; i < todo.length; i += 5) {
    const res = await Promise.all(todo.slice(i, i + 5).map(async c => ({ c, r: await notifyCollegeLink(c.id, me.id) })));
    for (const { c, r } of res) { if (r.ok) sent++; else failed.push(`${c.name}: ${r.error}`); }
  }
  const skipped = all.filter(c => !c.disabledAt).length - todo.length;
  await recordAudit({ actorId: me.id, action: 'Sent registration links to all colleges', object: `${sent} sent`, note: `${failed.length} failed, ${skipped} not eligible (no email, switched off or expired)` });
  done();
  return { ok: `${sent} sent. ${skipped} colleges were left out (no contact email, link off or expired).${failed.length ? ` ${failed.length} failed: ${failed.slice(0, 3).join('; ')}` : ''}` };
}

export async function toggleJoin(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
  if (c.disabledAt) return { error: disabledMsg(c) };
  const on = !c.joinEnabled;
  await db().update(s.colleges).set({ joinEnabled: on }).where(eq(s.colleges.id, c.id));
  await recordAudit({ actorId: me.id, action: on ? 'Switched registration link on' : 'Switched registration link off', object: c.name });
  done();
  return { ok: on ? 'Link is on.' : 'Link is off.' };
}

// Another 30 days from today, and the link is switched on
export async function extendJoin(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
  if (c.disabledAt) return { error: disabledMsg(c) };
  await db().update(s.colleges).set({ joinExpiresAt: newJoinExpiry(), joinEnabled: true, joinCode: c.joinCode ?? newJoinCode() }).where(eq(s.colleges.id, c.id));
  await recordAudit({ actorId: me.id, action: 'Extended registration link', object: c.name, note: 'Valid for 30 more days' });
  done();
  return { ok: 'Extended by 30 days.' };
}

// A new link. The old one stops working at once.
export async function newJoinLink(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
  if (c.disabledAt) return { error: disabledMsg(c) };
  await db().update(s.colleges).set({ joinCode: newJoinCode(), joinExpiresAt: newJoinExpiry(), joinEnabled: true, joinSentAt: null, joinSentBy: null }).where(eq(s.colleges.id, c.id));
  await recordAudit({ actorId: me.id, action: 'Made a new registration link', object: c.name, note: 'The old link no longer works' });
  done();
  return { ok: 'New link made. The old one no longer works.' };
}

/* ---------- Settings ---------- */
// The address that is copied on every email to a college
export async function saveCcEmail(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  if (!can(me, 'system.settings')) return { error: 'You cannot change settings.' };
  const email = String(f.get('email') ?? '').trim().toLowerCase();
  if (!EMAIL.test(email)) return { error: 'Enter a valid email address.', values: { email } };
  await setSetting('cc_email', email, me.id);
  await recordAudit({ actorId: me.id, action: 'Changed system setting', object: 'Copy address for college emails', note: email });
  revalidatePath('/admin/settings'); done();
  return { ok: 'Saved.' };
}

// The email that sends a college its registration link: subject and text, with {college}, {link} and {valid_until}
export async function saveLinkTemplate(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  if (!can(me, 'system.settings')) return { error: 'You cannot change settings.' };
  if (String(f.get('intent')) === 'reset') {
    await db().delete(s.settings).where(inArray(s.settings.key, ['college_link_subject', 'college_link_body']));
    await recordAudit({ actorId: me.id, action: 'Changed system setting', object: 'Email to colleges: registration link', note: 'Restored the default text' });
    revalidatePath('/admin/settings');
    return { ok: 'The default text is back.' };
  }
  const subject = String(f.get('subject') ?? '').replace(/[\r\n]+/g, ' ').trim(), body = String(f.get('body') ?? '').replace(/\r\n/g, '\n').trim();
  const problem = templateProblem(subject, body);
  if (problem) return { error: problem, values: { subject, body } };
  await setSetting('college_link_subject', subject, me.id);
  await setSetting('college_link_body', body, me.id);
  await recordAudit({ actorId: me.id, action: 'Changed system setting', object: 'Email to colleges: registration link', note: subject });
  revalidatePath('/admin/settings');
  return { ok: 'Saved. The next link email uses this text.' };
}
