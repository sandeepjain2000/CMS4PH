import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/forms';
import { newCaptcha } from '@/lib/captcha';
import { currentUser } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import { DEMO_ACCOUNTS } from '@/lib/demo-accounts';
import { ROLE_TITLE } from '@/lib/format';

export const metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  if (await currentUser()) redirect('/');
  const showDemo = (await getSetting('show_demo_credentials')) === 'true';
  const { notice } = await searchParams;
  return (
    <main className="signin">
      <div className="signin-card">
        <div>
          <div className="row">
            <span className="brandmark" aria-hidden="true">CM</span>
            <div><div className="b">Competition Management System</div><div className="xs muted">QA environment</div></div>
          </div>
          <h1 className="mt6" style={{ fontSize: 20 }}>Sign in</h1>
          {notice === 'password-set' && <div className="alert ok xs mt3" role="status"><span className="ico">✓</span><div>Your password is saved. Sign in with it now.</div></div>}
          {notice === 'verified' && <div className="alert ok xs mt3" role="status"><span className="ico">✓</span><div>Your email is confirmed. Sign in with the password you chose.</div></div>}
          {notice === 'expired' && <div className="alert xs mt3" role="status"><span className="ico">i</span><div>Your session ended. Sign in again to continue.</div></div>}
          <LoginForm captcha={newCaptcha()} />
          <p className="xs muted mt4"><Link href="/privacy" className="ulink">Privacy policy</Link></p>
        </div>
      </div>

        {showDemo && (
          <details className="card demo-creds">
            <summary className="b">Demo accounts and passwords ({DEMO_ACCOUNTS.length})</summary>
            <p className="xs muted mt2">The password is always the username followed by 123. If someone changes a password in the app, this list is out of date until an organiser or super admin uses Restore demo passwords in System settings.</p>
            <div className="tbl mt2"><table className="t">
              <thead><tr><th scope="col">Role</th><th scope="col">Name</th><th scope="col">Username</th><th scope="col">Password</th><th scope="col">What it shows</th></tr></thead>
              <tbody>{DEMO_ACCOUNTS.map(a => (
                <tr key={a.id}>
                  <td className="xs">{a.role === 'participant' ? 'Student' : a.role === 'admin' ? 'Super admin' : ROLE_TITLE[a.role]}</td>
                  <td className="xs">{a.name}</td>
                  <td><code>{a.username}</code></td>
                  <td><code>{a.password}</code></td>
                  <td className="xs">{a.note}</td>
                </tr>))}
              </tbody>
            </table></div>
          </details>
        )}
    </main>
  );
}
