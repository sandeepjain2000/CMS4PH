import Link from 'next/link';
import { ResetForm } from '@/components/forms';
import { findToken } from '@/lib/auth-tokens';

export const metadata = { title: 'Choose a password' };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = '' } = await searchParams;
  const found = await findToken(token);
  return (
    <main className="signin">
      <div className="signin-card">
        <div>
          <div className="row">
            <span className="brandmark" aria-hidden="true">CM</span>
            <div><div className="b">Competition Management System</div></div>
          </div>
          {found ? <>
            <h1 className="mt6" style={{ fontSize: 20 }}>{found.token.kind === 'invite' ? `Welcome, ${found.user.name}` : 'Choose a new password'}</h1>
            <p className="xs muted mt2">{found.token.kind === 'invite' ? 'Choose a password for your account.' : `Choose a new password for ${found.user.name}. You will be signed out on every device.`}</p>
            <ResetForm token={token} invite={found.token.kind === 'invite'} />
          </> : <>
            <h1 className="mt6" style={{ fontSize: 20 }}>This link no longer works</h1>
            <p className="xs muted mt2">The link has expired or was already used. A link works once, for 1 hour (7 days for an invitation).</p>
            <p className="mt4"><Link href="/forgot-password" className="btn p">Get a new link</Link></p>
          </>}
          <p className="xs mt4"><Link href="/login" className="ulink">Back to sign in</Link></p>
        </div>
      </div>
    </main>
  );
}
