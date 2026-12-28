'use server';
/* Colleges: contact email, student registration link, and the emails to a college.
   Allowed for roles with 'users.manage' or 'system.settings' (organiser and super admin). */
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { recordAudit } from '@/lib/audit';
import { parseCsv } from '@/lib/csv';
import { isMailConfigured } from '@/lib/mail';
import { joinState, newJoinCode, newJoinExpiry } from '@/lib/college-join';
import { notifyCollegeLink, notifyCollegeList } from '@/lib/notify';
import { setSetting } from '@/lib/settings';

export type CollegeState = { error?: string; ok?: string; skipped?: { row: number; who: string; why: string }[] };

async function allowed() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'users.manage') && !can(u, 'system.settings')) throw new Error('You do not have permission to do this.');
  return u;
}
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const done = () => revalidatePath('/admin/colleges');
const collegeOf = async (f: FormData) => (await db().select().from(s.colleges).where(eq(s.colleges.id, String(f.get('collegeId') ?? ''))).limit(1))[0] ?? null;

const NAME_HEADERS = ['college', 'college name', 'name', 'institute', 'institution'];
const MAIL_HEADERS = ['email', 'email id', 'emailid', 'contact email', 'e-mail', 'email address'];

// A list of colleges with their contact emails. A name that exists gets its email updated; a new name is added with its own link.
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
  const ni = head.findIndex(h => NAME_HEADERS.includes(h)), ei = head.findIndex(h => MAIL_HEADERS.includes(h));
  if (ni < 0 || ei < 0) return { error: 'The first row must name the columns: college name, email.' };
  const body = rows.slice(1);
  if (!body.length) return { error: 'The file has a header row but no colleges.' };
  if (body.length > 500) return { error: `Upload at most 500 colleges at a time. This file has ${body.length}.` };

  const existing = new Map((await db().select({ id: s.colleges.id, name: s.colleges.name, email: s.colleges.contactEmail }).from(s.colleges)).map(c => [c.name.toLowerCase(), c]));
  const skipped: NonNullable<CollegeState['skipped']> = [], seen = new Set<string>();
  let added = 0, updated = 0, same = 0;
  const inserts: (typeof s.colleges.$inferInsert)[] = [], updates: { id: string; email: string }[] = [];
  body.forEach((r, i) => {
    const row = i + 2, name = (r[ni] ?? '').replace(/\s+/g, ' ').trim(), email = (r[ei] ?? '').trim().toLowerCase(), bad = (why: string) => skipped.push({ row, who: name || email || '(empty)', why });
    if (name.length < 3) return bad('College name is missing.');
    if (!EMAIL.test(email)) return bad('Email address is not valid.');
    if (seen.has(name.toLowerCase())) return bad('This college is already in the file.');
    seen.add(name.toLowerCase());
    const have = existing.get(name.toLowerCase());
    if (!have) { inserts.push({ id: `c-${randomUUID()}`, name: name.slice(0, 160), contactEmail: email, joinCode: newJoinCode(), joinExpiresAt: newJoinExpiry() }); added++; }
    else if ((have.email ?? '').toLowerCase() !== email) { updates.push({ id: have.id, email }); updated++; }
    else same++;
  });
  for (let i = 0; i < inserts.length; i += 100) await db().insert(s.colleges).values(inserts.slice(i, i + 100));
  for (const u of updates) await db().update(s.colleges).set({ contactEmail: u.email }).where(eq(s.colleges.id, u.id));
  await recordAudit({ actorId: me.id, action: 'Uploaded colleges', object: `${added} added, ${updated} updated`, note: `${same} unchanged, ${skipped.length} row(s) skipped` });
  done();
  return { ok: `${added} college${added === 1 ? '' : 's'} added, ${updated} updated, ${same} unchanged.`, skipped };
}

export async function saveContactEmail(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
  const email = String(f.get('email') ?? '').trim().toLowerCase();
  if (email && !EMAIL.test(email)) return { error: 'Enter a valid email address.' };
  await db().update(s.colleges).set({ contactEmail: email || null }).where(eq(s.colleges.id, c.id));
  await recordAudit({ actorId: me.id, action: 'Changed college contact email', object: c.name, note: email || 'Removed' });
  done();
  return { ok: email ? 'Saved.' : 'Email removed.' };
}

const mailProblem = () => (isMailConfigured() ? null : 'Email is not set up (ZeptoMail). Copy the link and send it yourself.');

export async function sendLink(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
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
  const p = mailProblem(); if (p) return { error: p };
  const r = await notifyCollegeList(c.id, me.id);
  if (!r.ok) return { error: r.error };
  await recordAudit({ actorId: me.id, action: 'Sent student list to college', object: c.name, note: `To ${r.to}${r.cc ? `, CC ${r.cc}` : ''}` });
  done();
  return { ok: `Student list sent to ${r.to}${r.cc ? `, copy to ${r.cc}` : ''}.` };
}

// Send the link to every college that has a contact email and an active link
export async function sendAllLinks(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  if (f.get('confirm') !== 'on') return { error: 'Tick the box to confirm.' };
  const p = mailProblem(); if (p) return { error: p };
  const all = await db().select().from(s.colleges);
  const todo = all.filter(c => c.contactEmail && c.joinCode && joinState(c) === 'ok');
  let sent = 0; const failed: string[] = [];
  for (let i = 0; i < todo.length; i += 5) {
    const res = await Promise.all(todo.slice(i, i + 5).map(async c => ({ c, r: await notifyCollegeLink(c.id, me.id) })));
    for (const { c, r } of res) { if (r.ok) sent++; else failed.push(`${c.name}: ${r.error}`); }
  }
  const skipped = all.length - todo.length;
  await recordAudit({ actorId: me.id, action: 'Sent registration links to all colleges', object: `${sent} sent`, note: `${failed.length} failed, ${skipped} not eligible (no email, switched off or expired)` });
  done();
  return { ok: `${sent} sent. ${skipped} colleges were left out (no contact email, link off or expired).${failed.length ? ` ${failed.length} failed: ${failed.slice(0, 3).join('; ')}` : ''}` };
}

export async function toggleJoin(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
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
  const until = newJoinExpiry();
  await db().update(s.colleges).set({ joinExpiresAt: until, joinEnabled: true, joinCode: c.joinCode ?? newJoinCode() }).where(eq(s.colleges.id, c.id));
  await recordAudit({ actorId: me.id, action: 'Extended registration link', object: c.name, note: 'Valid for 30 more days' });
  done();
  return { ok: 'Extended by 30 days.' };
}

// A new link. The old one stops working at once.
export async function newJoinLink(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  const c = await collegeOf(f);
  if (!c) return { error: 'This college no longer exists.' };
  await db().update(s.colleges).set({ joinCode: newJoinCode(), joinExpiresAt: newJoinExpiry(), joinEnabled: true, joinSentAt: null, joinSentBy: null }).where(eq(s.colleges.id, c.id));
  await recordAudit({ actorId: me.id, action: 'Made a new registration link', object: c.name, note: 'The old link no longer works' });
  done();
  return { ok: 'New link made. The old one no longer works.' };
}

// The address that is copied on every email to a college
export async function saveCcEmail(_: CollegeState, f: FormData): Promise<CollegeState> {
  const me = await allowed();
  if (!can(me, 'system.settings')) return { error: 'You cannot change settings.' };
  const email = String(f.get('email') ?? '').trim().toLowerCase();
  if (!EMAIL.test(email)) return { error: 'Enter a valid email address.' };
  await setSetting('cc_email', email, me.id);
  await recordAudit({ actorId: me.id, action: 'Changed system setting', object: 'Copy address for college emails', note: email });
  revalidatePath('/admin/settings'); done();
  return { ok: 'Saved.' };
}
