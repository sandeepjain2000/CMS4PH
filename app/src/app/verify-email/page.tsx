import Link from 'next/link';
import { ConfirmEmailForm } from '@/components/forms';
import { findToken } from '@/lib/auth-tokens';

export const metadata = { title: 'Confirm your email', robots: { index: false, follow: false } };

// The link only shows a button. Mail scanners open links on their own, so opening must not confirm anything.
export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = '' } = await searchParams;
  const found = await findToken(token, ['verify']);
  return (
    <main className="signin">
      <div className="signin-card">
        <div>
          <div className="row">
            <span className="brandmark" aria-hidden="true">CM</span>
            <div><div className="b">Competition Management System</div></div>
          </div>
          {found ? <>
            <h1 className="mt6" style={{ fontSize: 20 }}>Confirm your email</h1>
            <p className="xs muted mt2">{found.user.name}, press the button to confirm <b>{found.user.email}</b> and finish registering.</p>
            <ConfirmEmailForm token={token} />
          </> : <>
            <h1 className="mt6" style={{ fontSize: 20 }}>This link no longer works</h1>
            <p className="xs muted mt2">The link has expired or was already used. If you have not confirmed yet, go to the sign-in page and use Forgot password to get a new link. If you already confirmed, just sign in.</p>
          </>}
          <p className="xs mt4"><Link href="/login" className="ulink">Go to sign in</Link></p>
        </div>
      </div>
    </main>
  );
}
