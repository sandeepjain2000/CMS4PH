'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser } from '@/lib/session';
import { notifyForumPending } from '@/lib/notify';
import { canUseForum, forumEventsFor, isModerator, LIMITS, statusOf } from '@/lib/forum';

export type FormState = { error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string>; ok?: string };

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const newId = (p: string) => `${p}-${randomUUID()}`;
const audit = (actorId: string, action: string, object: string, note: string, eventId?: string | null) =>
  db().insert(s.auditLog).values({ id: newId('a'), actorId, action, object, note, eventId: eventId || null });

async function forumUser() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!canUseForum(u)) throw new Error('The discussion forum is only for students, faculty and organisers.');
  return u;
}

export async function createQuestion(_: FormState, f: FormData): Promise<FormState> {
  const u = await forumUser();
  const values = { ev: str(f, 'ev'), title: str(f, 'title'), body: str(f, 'body') };
  const fieldErrors: Record<string, string> = {};
  if (values.title.length < LIMITS.titleMin) fieldErrors.title = `Enter a title of at least ${LIMITS.titleMin} characters.`;
  else if (values.title.length > LIMITS.titleMax) fieldErrors.title = `Keep the title under ${LIMITS.titleMax} characters.`;
  if (values.body.length < LIMITS.bodyMin) fieldErrors.body = 'Describe your question in a little more detail.';
  else if (values.body.length > LIMITS.bodyMax) fieldErrors.body = `Keep the details under ${LIMITS.bodyMax} characters.`;
  if (values.ev && !(await forumEventsFor(u)).some(e => e.id === values.ev)) fieldErrors.ev = 'Choose one of your events, or General.';
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };

  const mod = isModerator(u), id = newId('q'), now = new Date();
  await db().batch([
    db().insert(s.forumQuestions).values({ id, eventId: values.ev || null, authorId: u.id, title: values.title, body: values.body,
      status: mod ? 'approved' : 'pending', ...(mod ? { decidedBy: u.id, decidedAt: now } : {}), createdAt: now, lastActivityAt: now }),
    audit(u.id, 'Posted forum question', values.title, mod ? 'Published' : 'Waiting for approval', values.ev),
  ]);
  if (!mod) after(() => notifyForumPending('question', id, values.title, u.id, values.ev || null));
  revalidatePath('/forum', 'layout');
  redirect(`/forum/${id}?posted=${mod ? 'published' : 'pending'}`);
}

export async function createReply(_: FormState, f: FormData): Promise<FormState> {
  const u = await forumUser();
  const questionId = str(f, 'questionId'), body = str(f, 'body');
  if (body.length < LIMITS.replyMin) return { fieldErrors: { body: 'Write a reply before sending.' }, values: { body } };
  if (body.length > LIMITS.bodyMax) return { fieldErrors: { body: `Keep the reply under ${LIMITS.bodyMax} characters.` }, values: { body } };
  const q = await statusOf('question', questionId);
  // Replies only on published questions
  if (!q || q.status !== 'approved') return { error: 'This question is not open for replies.', values: { body } };

  const mod = isModerator(u), now = new Date();
  const ops = [
    db().insert(s.forumReplies).values({ id: newId('r'), questionId, authorId: u.id, body, status: mod ? 'approved' : 'pending', ...(mod ? { decidedBy: u.id, decidedAt: now } : {}), createdAt: now }),
    audit(u.id, 'Posted forum reply', q.title, mod ? 'Published' : 'Waiting for approval'),
  ] as const;
  if (mod) await db().batch([...ops, db().update(s.forumQuestions).set({ lastActivityAt: now }).where(eq(s.forumQuestions.id, questionId))]);
  else {
    await db().batch(ops);
    const [qe] = await db().select({ eventId: s.forumQuestions.eventId }).from(s.forumQuestions).where(eq(s.forumQuestions.id, questionId)).limit(1);
    after(() => notifyForumPending('reply', questionId, q.title, u.id, qe?.eventId ?? null));
  }
  revalidatePath('/forum', 'layout');
  return { ok: mod ? 'Reply published.' : 'Sent for approval. Your reply appears once the organiser approves it.' };
}

type Kind = 'question' | 'reply';
const kindOf = (f: FormData): Kind => (str(f, 'kind') === 'reply' ? 'reply' : 'question');

async function moderator() {
  const u = await forumUser();
  if (!isModerator(u)) throw new Error('Only organisers can approve or reject forum posts.');
  return u;
}

export async function approvePost(f: FormData) {
  const u = await moderator(), kind = kindOf(f), id = str(f, 'id');
  const it = await statusOf(kind, id);
  if (!it || it.status !== 'pending') return; // already decided by someone else, or gone
  if (kind === 'reply' && it.questionStatus !== 'approved') return;
  const now = new Date(), set = { status: 'approved' as const, decidedBy: u.id, decidedAt: now, rejectReason: null };
  const table = kind === 'question' ? s.forumQuestions : s.forumReplies;
  await db().batch([
    db().update(table).set(set).where(and(eq(table.id, id), eq(table.status, 'pending'))),
    db().update(s.forumQuestions).set({ lastActivityAt: now }).where(eq(s.forumQuestions.id, it.questionId)),
    audit(u.id, `Approved forum ${kind}`, it.title, ''),
  ]);
  revalidatePath('/forum', 'layout');
}

export async function rejectPost(_: FormState, f: FormData): Promise<FormState> {
  const u = await moderator(), kind = kindOf(f), id = str(f, 'id'), reason = str(f, 'reason');
  if (!reason) return { fieldErrors: { reason: 'Give a short reason. The author sees it.' } };
  if (reason.length > LIMITS.reasonMax) return { fieldErrors: { reason: `Keep the reason under ${LIMITS.reasonMax} characters.` }, values: { reason } };
  const it = await statusOf(kind, id);
  if (!it || it.status !== 'pending') return { error: 'This post was already decided.' };
  const table = kind === 'question' ? s.forumQuestions : s.forumReplies;
  await db().batch([
    db().update(table).set({ status: 'rejected', rejectReason: reason, decidedBy: u.id, decidedAt: new Date() }).where(and(eq(table.id, id), eq(table.status, 'pending'))),
    audit(u.id, `Rejected forum ${kind}`, it.title, reason),
  ]);
  revalidatePath('/forum', 'layout');
  return { ok: 'Rejected. The author can see your reason.' };
}
