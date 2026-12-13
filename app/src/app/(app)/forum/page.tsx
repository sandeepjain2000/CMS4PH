import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canUseForum, isModerator, listQuestions, pendingItems, type ListTab } from '@/lib/forum';
import { fmt } from '@/lib/format';
import { Empty, Moderate, StatusBadge, Who } from './ui';

export const metadata = { title: 'Discussion forum' };

type Tab = ListTab | 'review';

export default async function ForumPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!canUseForum(u)) redirect('/');
  const mod = isModerator(u), { tab: asked } = await searchParams;
  const allowed: Tab[] = mod ? ['review', 'published', 'rejected'] : ['all', 'mine'];
  const tab: Tab = allowed.includes(asked as Tab) ? (asked as Tab) : allowed[0];

  const pending = mod ? await pendingItems() : [];
  const list = tab === 'review' ? [] : await listQuestions(u, tab);
  const labels: Record<Tab, string> = { review: `Needs approval ${pending.length}`, published: 'Published', rejected: 'Not published', all: 'All discussions', mine: 'My posts' };

  return (
    <>
      <div className="ph">
        <div>
          <h1>Discussion forum</h1>
          <p>{mod ? 'Review each question and reply before it goes public. Your own posts are published straight away.'
            : 'Ask the organisers a question that everyone can learn from. The organiser checks questions and replies before they appear. Judges do not see this forum.'}</p>
        </div>
        <Link className="btn p" href="/forum/new">{mod ? 'Post a topic' : 'Ask a question'}</Link>
      </div>

      <nav className="tabs" aria-label="Filter discussions">
        {allowed.map(k => <Link key={k} className={'tab' + (tab === k ? ' on' : '')} href={`/forum?tab=${k}`} aria-current={tab === k ? 'page' : undefined} style={{ textDecoration: 'none' }}>{labels[k]}</Link>)}
      </nav>

      {tab === 'review' ? (
        pending.length ? (
          <div className="tbl"><table className="t">
            <thead><tr><th scope="col">Waiting</th><th scope="col">From</th><th scope="col">Event</th></tr></thead>
            <tbody>{pending.map(x => (
              <tr key={x.kind + x.id}>
                <td>
                  {x.kind === 'reply' ? <><span className="badge s-pend">Reply</span> to </> : <><span className="badge s-warn">Question</span> </>}
                  <Link href={`/forum/${x.questionId}`}><b>{x.title}</b></Link>
                  <div className="xs post-body" style={{ maxWidth: 560, marginTop: 4 }}>{x.body}</div>
                  <Moderate kind={x.kind} id={x.id} />
                </td>
                <td className="xs"><Who name={x.authorName} role={x.authorRole} /><div className="sub">{fmt(x.createdAt)}</div></td>
                <td className="xs">{x.eventName ?? 'General'}</td>
              </tr>))}
            </tbody>
          </table></div>
        ) : <div className="tbl"><Empty title="Nothing waiting for approval" desc="New questions and replies from students and faculty appear here first." /></div>
      ) : list.length ? (
        <div className="tbl"><table className="t">
          <thead><tr><th scope="col">Discussion</th><th scope="col">Event</th><th scope="col">Asked by</th><th scope="col">Replies</th></tr></thead>
          <tbody>{list.map(q => (
            <tr key={q.id}>
              <td><Link href={`/forum/${q.id}`}><b>{q.title}</b></Link> <StatusBadge status={q.status} />
                <div className="sub" style={{ maxWidth: 460 }}>{q.body.length > 110 ? q.body.slice(0, 110) + '…' : q.body}</div></td>
              <td className="xs">{q.eventName ?? 'General'}</td>
              <td className="xs"><Who name={q.authorName} role={q.authorRole} /><div className="sub">{fmt(q.createdAt)}</div></td>
              <td className="xs tnum">{q.replies}{q.replies > 0 && <div className="sub">Last: {fmt(q.lastActivityAt)}</div>}</td>
            </tr>))}
          </tbody>
        </table></div>
      ) : (
        <div className="tbl">
          <Empty title={tab === 'mine' ? 'You have not posted yet' : tab === 'rejected' ? 'Nothing rejected' : 'No discussions yet'}
            desc={tab === 'rejected' ? 'Posts you decline appear here.' : 'Ask a question. The organiser reviews it before it is published.'}>
            {tab !== 'rejected' && <Link className="btn p sm" href="/forum/new">Ask a question</Link>}
          </Empty>
        </div>
      )}
    </>
  );
}
