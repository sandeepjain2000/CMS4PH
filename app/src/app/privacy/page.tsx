import Link from 'next/link';

export const metadata = { title: 'Privacy policy' };

// Plain, general wording. Have it reviewed before the system is used outside a pilot.
export default function PrivacyPage() {
  return (
    <main className="signin">
      <article className="signin-card" style={{ maxWidth: 720 }}>
        <div>
          <div className="row">
            <span className="brandmark" aria-hidden="true">CM</span>
            <div><div className="b">Competition Management System</div></div>
          </div>
          <h1 className="mt6" style={{ fontSize: 22 }}>Privacy policy</h1>
          <p className="xs muted">Last updated: December 2026</p>

          <h2 className="mt4" style={{ fontSize: 16 }}>What this system is for</h2>
          <p className="mt2">This system runs inter-college competitions. It lets organisers set up events, students form teams and submit work, judges score it, and colleges follow how their students are doing.</p>

          <h2 className="mt4" style={{ fontSize: 16 }}>What we collect</h2>
          <ul className="mt2" style={{ paddingLeft: 20 }}>
            <li>Your name, email address, role (student, faculty, judge, sponsor or organiser) and college.</li>
            <li>What you do in the system: your team, submissions, scores, messages, forum posts, certificates and sign-in times.</li>
            <li>If you win a prize, the payment details you give so the prize can be paid.</li>
          </ul>

          <h2 className="mt4" style={{ fontSize: 16 }}>How we use it</h2>
          <p className="mt2">We use your details to run the competition: to sign you in, to show you the right screens, to send emails about your event (invitations, reminders, results), and to keep a record of who changed what. We do not sell your information and we do not use it for advertising.</p>

          <h2 className="mt4" style={{ fontSize: 16 }}>Who can see it</h2>
          <p className="mt2">The organiser can see everything in their event. Judges see the teams they score. Faculty see the students of their own college. Other students see only what you post in the forum. Sponsors see event totals, not personal details.</p>

          <h2 className="mt4" style={{ fontSize: 16 }}>Services we rely on</h2>
          <p className="mt2">Your data is stored with our hosting, database, file storage and email providers, and online meetings run on Microsoft Teams. They handle it only to provide the service.</p>

          <h2 className="mt4" style={{ fontSize: 16 }}>How long we keep it</h2>
          <p className="mt2">We keep event records for as long as the organiser needs them for the event and for reference afterwards. Old events can be archived.</p>

          <h2 className="mt4" style={{ fontSize: 16 }}>Your choices</h2>
          <p className="mt2">You can ask the organiser to correct or delete your information, or to close your account. Passwords are stored in scrambled form, and sign-in is protected against repeated wrong guesses.</p>

          <h2 className="mt4" style={{ fontSize: 16 }}>Questions</h2>
          <p className="mt2">Please write to the organiser of your event. Their contact details are on the event page.</p>

          <p className="xs mt6"><Link href="/login" className="ulink">Back to sign in</Link></p>
        </div>
      </article>
    </main>
  );
}
