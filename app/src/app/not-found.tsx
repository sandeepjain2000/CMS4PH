import Link from 'next/link';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main className="signin">
      <div className="signin-card">
        <div>
          <div className="row">
            <span className="brandmark" aria-hidden="true">CM</span>
            <div><div className="b">Competition Management System</div></div>
          </div>
          <h1 className="mt6" style={{ fontSize: 20 }}>We could not find that page</h1>
          <p className="xs muted mt2">The address may be mistyped, the page may have moved, or you may not have access to it. If you followed a link from an email, it may be out of date.</p>
          <p className="mt4"><Link href="/" className="btn p">Go to the home page</Link></p>
        </div>
      </div>
    </main>
  );
}
