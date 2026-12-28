import Link from 'next/link';
import { JoinForm } from '@/components/forms';
import { newCaptcha } from '@/lib/captcha';
import { collegeByCode, joinState } from '@/lib/college-join';

export const metadata = { title: 'Register', robots: { index: false, follow: false } };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const college = await collegeByCode(code);
  const state = college ? joinState(college) : 'off';
  const ok = !!college && state === 'ok';
  return (
    <main className="signin">
      <div className="signin-card">
        <div>
          <div className="row">
            <span className="brandmark" aria-hidden="true">CM</span>
            <div><div className="b">Competition Management System</div></div>
          </div>
          {ok ? <>
            <h1 className="mt6" style={{ fontSize: 20 }}>Register as a student</h1>
            <p className="mt2"><b>{college.name}</b></p>
            <p className="xs muted mt1">Your college is filled in from this link. After you register we email you a link to confirm your address. Registering does not enter you in a competition; that is a separate step.</p>
            <JoinForm code={code} captcha={newCaptcha()} />
          </> : <>
            <h1 className="mt6" style={{ fontSize: 20 }}>This link is not active</h1>
            <p className="xs muted mt2">{state === 'expired' ? 'The registration link has expired.' : 'The registration link was switched off or is not correct.'} Ask your college for a new one.</p>
          </>}
          <p className="xs mt4"><Link href="/login" className="ulink">Already registered? Sign in</Link> · <Link href="/privacy" className="ulink">Privacy policy</Link></p>
        </div>
      </div>
    </main>
  );
}
