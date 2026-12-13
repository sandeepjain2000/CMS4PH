import type { PostStatus, Role } from '@/db/schema';
import { FORUM_ROLE_LABEL } from '@/lib/forum';
import { ROLE_TITLE } from '@/lib/format';
import { approvePost } from './actions';
import { RejectForm } from '@/components/forms';

export const Who = ({ name, role }: { name: string; role: Role }) => <><b>{name}</b> <span className="tag">{FORUM_ROLE_LABEL[role] ?? ROLE_TITLE[role]}</span></>;

export function StatusBadge({ status }: { status: PostStatus }) {
  if (status === 'pending') return <span className="badge s-warn">Waiting for approval</span>;
  if (status === 'rejected') return <span className="badge s-fail">Not published</span>;
  return null;
}

// Approve is a plain form posting to a server action; Reject asks for a reason first
export function Moderate({ kind, id }: { kind: 'question' | 'reply'; id: string }) {
  return (
    <div className="row wrap mt2" style={{ alignItems: 'flex-start' }}>
      <form action={approvePost} className="inline">
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="btn p sm">Approve</button>
      </form>
      <RejectForm kind={kind} id={id} />
    </div>
  );
}

export function Empty({ title, desc, children }: { title: string; desc?: string; children?: React.ReactNode }) {
  return <div className="empty"><div className="ei" aria-hidden="true">i</div><div className="h3">{title}</div>{desc && <p>{desc}</p>}{children}</div>;
}
