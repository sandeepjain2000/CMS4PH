import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canManageEvents, getEventFor } from '@/lib/events';
import { postsOf, threadsOf } from '@/lib/compete';
import { MessageForm, ThreadReply } from '@/components/compete-forms';
import { fmt } from '@/lib/format';
import { Empty } from '@/app/(app)/forum/ui';

export default async function MessagesPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const org = canManageEvents(u);
  const threads = await threadsOf(id, org ? undefined : u.id);
  const posts = await Promise.all(threads.map(t => postsOf(t.id)));
  return (
    <>
      <div className="ph"><div><h1>Messages</h1><p>Private with the organiser. Use the discussion forum for questions everyone can learn from.</p></div></div>
      {!org && <MessageForm eventId={id} />}
      {threads.length ? threads.map((t, i) => (
        <section key={t.id} className="card mt3">
          <h2 className="h3">{t.subject}</h2>
          <p className="xs muted">{t.who} · {fmt(t.createdAt)}</p>
          <ol className="xs mt2" style={{ paddingLeft: 18 }}>{posts[i].map(p => <li key={p.id} style={{ marginBottom: 8 }}><b>{p.by}</b> · {fmt(p.at)}<div className="post-body">{p.body}</div></li>)}</ol>
          <ThreadReply eventId={id} threadId={t.id} />
        </section>
      )) : <Empty title="No messages" desc="Start a private thread with the organiser." />}
    </>
  );
}
