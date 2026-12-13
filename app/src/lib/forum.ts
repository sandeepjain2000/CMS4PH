/* Moderated discussion forum: access rules and queries.
   - Only students (participants), faculty and organisers can use it. Judges and sponsors cannot.
   - Questions and replies from students and faculty wait for an organiser's approval.
   - Everyone allowed in sees approved posts. Authors also see their own pending or rejected posts.
   - Organisers see everything and approve or reject. Their own posts are published straight away. */
import { and, asc, desc, eq, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db, schema as s } from '@/db';
import type { PostStatus, Role, User } from '@/db/schema';
import { can } from '@/lib/permissions';

// Access comes from src/lib/permissions.ts: forum.use (students, faculty, organiser), forum.moderate (organiser)
export const canUseForum = (u: Pick<User, 'role'> | null) => can(u, 'forum.use');
export const isModerator = (u: Pick<User, 'role'>) => can(u, 'forum.moderate');
export const FORUM_ROLE_LABEL: Partial<Record<Role, string>> = { participant: 'Student', faculty: 'Faculty', organiser: 'Organiser' };

export const LIMITS = { titleMin: 5, titleMax: 120, bodyMin: 10, bodyMax: 1500, replyMin: 2, reasonMax: 500 };

const author = alias(s.users, 'author');

// Events a user may tag a question with
export async function forumEventsFor(u: User) {
  if (isModerator(u)) return db().select({ id: s.events.id, name: s.events.name }).from(s.events).where(sql`${s.events.status} <> 'draft'`).orderBy(asc(s.events.name));
  return db().selectDistinct({ id: s.events.id, name: s.events.name }).from(s.events)
    .innerJoin(s.eventMembers, eq(s.eventMembers.eventId, s.events.id))
    .where(and(eq(s.eventMembers.userId, u.id), eq(s.eventMembers.role, u.role), sql`${s.events.status} <> 'draft'`))
    .orderBy(asc(s.events.name));
}

// Questions this user may see at all
function visibleQuestions(u: User): SQL | undefined {
  return isModerator(u) ? undefined : or(eq(s.forumQuestions.status, 'approved'), eq(s.forumQuestions.authorId, u.id));
}

// Names the outer table in full: a bare "id" here would mean the reply's own id (see lib/events.ts)
const approvedReplies = sql<number>`(select count(*)::int from cms.forum_replies r where r.question_id = cms.forum_questions.id and r.status = 'approved')`;

export type ListTab = 'all' | 'mine' | 'published' | 'rejected';

export async function listQuestions(u: User, tab: ListTab) {
  let where: SQL | undefined;
  if (tab === 'published') where = eq(s.forumQuestions.status, 'approved');
  else if (tab === 'rejected') where = eq(s.forumQuestions.status, 'rejected');
  else if (tab === 'mine') where = and(visibleQuestions(u), or(eq(s.forumQuestions.authorId, u.id),
    sql`exists (select 1 from cms.forum_replies r where r.question_id = cms.forum_questions.id and r.author_id = ${u.id})`));
  else where = visibleQuestions(u);
  return db().select({
    id: s.forumQuestions.id, title: s.forumQuestions.title, body: s.forumQuestions.body, status: s.forumQuestions.status,
    createdAt: s.forumQuestions.createdAt, lastActivityAt: s.forumQuestions.lastActivityAt,
    eventName: s.events.name, authorName: author.name, authorRole: author.role, authorId: author.id, replies: approvedReplies,
  }).from(s.forumQuestions)
    .innerJoin(author, eq(author.id, s.forumQuestions.authorId))
    .leftJoin(s.events, eq(s.events.id, s.forumQuestions.eventId))
    .where(where)
    .orderBy(desc(s.forumQuestions.lastActivityAt));
}

// Everything waiting for an organiser, oldest first. Replies count only when their question is published.
export async function pendingItems() {
  const q = await db().select({
    kind: sql<'question'>`'question'`, id: s.forumQuestions.id, questionId: s.forumQuestions.id, title: s.forumQuestions.title, body: s.forumQuestions.body,
    createdAt: s.forumQuestions.createdAt, authorName: author.name, authorRole: author.role, eventName: s.events.name,
  }).from(s.forumQuestions).innerJoin(author, eq(author.id, s.forumQuestions.authorId)).leftJoin(s.events, eq(s.events.id, s.forumQuestions.eventId))
    .where(eq(s.forumQuestions.status, 'pending'));
  const r = await db().select({
    kind: sql<'reply'>`'reply'`, id: s.forumReplies.id, questionId: s.forumQuestions.id, title: s.forumQuestions.title, body: s.forumReplies.body,
    createdAt: s.forumReplies.createdAt, authorName: author.name, authorRole: author.role, eventName: s.events.name,
  }).from(s.forumReplies).innerJoin(s.forumQuestions, eq(s.forumQuestions.id, s.forumReplies.questionId))
    .innerJoin(author, eq(author.id, s.forumReplies.authorId)).leftJoin(s.events, eq(s.events.id, s.forumQuestions.eventId))
    .where(and(eq(s.forumReplies.status, 'pending'), eq(s.forumQuestions.status, 'approved')));
  return [...q, ...r].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

export async function pendingCount(): Promise<number> {
  const res = await db().execute<{ n: number }>(sql`select
    (select count(*)::int from cms.forum_questions where status = 'pending')
    + (select count(*)::int from cms.forum_replies r join cms.forum_questions q on q.id = r.question_id where r.status = 'pending' and q.status = 'approved') as n`);
  return Number(res.rows[0]?.n ?? 0);
}

// One question with the replies this user may see, or null when they may not see it
export async function getThread(u: User, id: string) {
  const [q] = await db().select({
    id: s.forumQuestions.id, title: s.forumQuestions.title, body: s.forumQuestions.body, status: s.forumQuestions.status,
    rejectReason: s.forumQuestions.rejectReason, createdAt: s.forumQuestions.createdAt, eventName: s.events.name,
    authorId: author.id, authorName: author.name, authorRole: author.role,
  }).from(s.forumQuestions).innerJoin(author, eq(author.id, s.forumQuestions.authorId)).leftJoin(s.events, eq(s.events.id, s.forumQuestions.eventId))
    .where(and(eq(s.forumQuestions.id, id), visibleQuestions(u))).limit(1);
  if (!q) return null;
  const replyWhere = isModerator(u) ? eq(s.forumReplies.questionId, id)
    : and(eq(s.forumReplies.questionId, id), or(eq(s.forumReplies.status, 'approved'), eq(s.forumReplies.authorId, u.id)));
  const replies = await db().select({
    id: s.forumReplies.id, body: s.forumReplies.body, status: s.forumReplies.status, rejectReason: s.forumReplies.rejectReason,
    createdAt: s.forumReplies.createdAt, authorId: author.id, authorName: author.name, authorRole: author.role,
  }).from(s.forumReplies).innerJoin(author, eq(author.id, s.forumReplies.authorId)).where(replyWhere).orderBy(asc(s.forumReplies.createdAt));
  return { q, replies };
}

export const statusOf = async (kind: 'question' | 'reply', id: string): Promise<{ status: PostStatus; questionId: string; authorId: string; title: string; questionStatus: PostStatus } | null> => {
  if (kind === 'question') {
    const [q] = await db().select({ status: s.forumQuestions.status, authorId: s.forumQuestions.authorId, title: s.forumQuestions.title }).from(s.forumQuestions).where(eq(s.forumQuestions.id, id)).limit(1);
    return q ? { ...q, questionId: id, questionStatus: q.status } : null;
  }
  const [r] = await db().select({ status: s.forumReplies.status, authorId: s.forumReplies.authorId, questionId: s.forumReplies.questionId, title: s.forumQuestions.title, questionStatus: s.forumQuestions.status })
    .from(s.forumReplies).innerJoin(s.forumQuestions, eq(s.forumQuestions.id, s.forumReplies.questionId)).where(eq(s.forumReplies.id, id)).limit(1);
  return r ?? null;
};

