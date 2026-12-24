import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ForgotForm } from '@/components/forms';
import { newCaptcha } from '@/lib/captcha';
import { currentUser } from '@/lib/session';

export const metadata = { title: 'Forgot password' };

export default async function ForgotPasswordPage() {
  if (await currentUser()) redirect('/account/password');
  return (
    <main className="signin">
      <div className="signin-card">
        <div>
          <div className="row">
            <span className="brandmark" aria-hidden="true">CM</span>
            <div><div className="b">Competition Management System</div></div>
          </div>
          <h1 className="mt6" style={{ fontSize: 20 }}>Forgot your password?</h1>
          <p className="xs muted mt2">Enter your username or the email address of your account. We will email you a link to choose a new password.</p>
          <ForgotForm captcha={newCaptcha()} />
          <p className="xs mt4"><Link href="/login" className="ulink">Back to sign in</Link></p>
        </div>
      </div>
    </main>
  );
}
