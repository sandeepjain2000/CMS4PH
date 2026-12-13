import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { canUseForum, forumEventsFor, isModerator } from '@/lib/forum';
import { QuestionForm } from '@/components/forms';

export const metadata = { title: 'Ask a question' };

export default async function NewQuestionPage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!canUseForum(u)) redirect('/');
  const mod = isModerator(u), events = await forumEventsFor(u);
  return (
    <>
      <nav className="crumb xs page-crumb" aria-label="Breadcrumb"><Link href="/forum">Discussion forum</Link> › <b>{mod ? 'Post a topic' : 'Ask a question'}</b></nav>
      <div className="ph"><div><h1>{mod ? 'Post a topic' : 'Ask a question'}</h1>
        <p>{mod ? 'Published straight away to students and faculty.' : 'The organiser reviews your question first. It appears in the forum once approved.'}</p></div></div>
      <div style={{ maxWidth: 720 }}><QuestionForm events={events} moderator={mod} /></div>
    </>
  );
}
