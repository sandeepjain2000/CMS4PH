'use server';
/* Sign in as a faculty member on their behalf, and go back. See lib/session.ts for how the two cookies work.
   Only people with the permission users.proxy (organiser and super admin) can start it, only for an active faculty account,
   never while already signed in on someone's behalf, and never for an account that has more power than the faculty role. */
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { currentUser, endProxySession, getProxy, startProxySession } from '@/lib/session';
import { can } from '@/lib/permissions';
import { recordAudit } from '@/lib/audit';

export async function startProxy(f: FormData): Promise<void> {
  const me = await currentUser();
  if (!me) redirect('/login');
  if (!can(me, 'users.proxy')) throw new Error('You do not have permission to sign in on someone\'s behalf.');
  if (await getProxy()) throw new Error('You are already signed in on someone\'s behalf. Return to your own account first.');
  const [t] = await db().select().from(s.users).where(eq(s.users.id, String(f.get('userId') ?? ''))).limit(1);
  if (!t || t.id === me.id) throw new Error('This account cannot be opened.');
  if (t.role !== 'faculty') throw new Error('You can only sign in on behalf of a faculty member.');
  if (t.status !== 'active') throw new Error(`${t.name} cannot be opened: the account is ${t.status === 'disabled' ? 'disabled' : 'not active yet'}.`);
  // Recorded first, while the session is still the organiser's, so the entry is theirs
  await recordAudit({ actorId: me.id, action: 'Started proxy sign-in', object: t.name, note: `Faculty${t.college ? `, ${t.college}` : ''}` });
  await startProxySession(me, t);
  redirect('/colleges');
}

export async function endProxy(): Promise<void> {
  const r = await endProxySession();
  if (!r) redirect('/login');
  await recordAudit({ actorId: r.organiser.id, action: 'Ended proxy sign-in', object: r.target.name, note: r.target.college ?? '' });
  redirect('/admin/colleges');
}
