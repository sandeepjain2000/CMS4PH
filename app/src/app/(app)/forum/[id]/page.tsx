import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canUseForum, getThread, isModerator } from '@/lib/forum';
import { fmt, plural } from '@/lib/format';
import { ReplyForm } from '@/components/forms';
import { Moderate, StatusBadge, Who } from '../ui';

export default async function ThreadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ posted?: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!canUseForum(u)) redirect('/');
  const [{ id }, { posted }] = await Promise.all([params, searchParams]);
  const t = await getThread(u, id);
  if (!t) notFound();
  const { q, replies } = t, mod = isModerator(u), published = replies.filter(r => r.status === 'approved').length;

  // Authors see their own held or rejected posts, with a note that others cannot
  const own = (status: string, authorId: string, reason: string | null) => <>
    {status === 'pending' && !mod && authorId === u.id && <div className="xs muted mt1">Only you can see this until the organiser approves it.</div>}
    {status === 'rejected' && reason && (mod || authorId === u.id) && <div className="xs mt1"><b>Reason:</b> {reason}</div>}
  </>;

  return (
    <>
      <nav className="crumb xs page-crumb" aria-label="Breadcrumb"><Link href="/forum">Discussion forum</Link> › <b>{q.title}</b></nav>
      <div className="ph"><div><h1>{q.title}</h1><p>{q.eventName ?? 'General'} · Public to students, faculty and organisers</p></div></div>

      <div role="status" aria-live="polite">
        {posted === 'pending' && <div className="alert ok xs" style={{ marginBottom: 12 }}><span className="ico">✓</span><div>Sent for approval. Your question appears in the forum once the organiser approves it.</div></div>}
        {posted === 'published' && <div className="alert ok xs" style={{ marginBottom: 12 }}><span className="ico">✓</span><div>Topic published.</div></div>}
      </div>

      <article className={'card' + (q.status !== 'approved' ? ' held' : '')}>
        <div className="row between wrap"><span><Who name={q.authorName} role={q.authorRole} /> <span className="xs muted">· {fmt(q.createdAt)}</span></span><StatusBadge status={q.status} /></div>
        <p className="mt2 post-body">{q.body}</p>
        {own(q.status, q.authorId, q.rejectReason)}
        {mod && q.status === 'pending' && <Moderate kind="question" id={q.id} />}
      </article>

      <h2 className="h3 mt4">{plural(published, 'reply', 'replies')}</h2>
      {replies.map(r => (
        <article key={r.id} className={'card' + (r.status !== 'approved' ? ' held' : '')} style={{ marginTop: 10 }}>
          <div className="row between wrap"><span><Who name={r.authorName} role={r.authorRole} /> <span className="xs muted">· {fmt(r.createdAt)}</span></span><StatusBadge status={r.status} /></div>
          <p className="xs mt2 post-body">{r.body}</p>
          {own(r.status, r.authorId, r.rejectReason)}
          {mod && r.status === 'pending' && q.status === 'approved' && <Moderate kind="reply" id={r.id} />}
        </article>
      ))}

      {q.status === 'approved'
        ? <ReplyForm questionId={q.id} moderator={mod} />
        : <p className="note mt4">{q.status === 'pending' ? 'Replies open once the question is approved.' : 'This question was not published, so it cannot take replies.'}</p>}
    </>
  );
}
