'use client';
import Link from 'next/link';
import { useEffect } from 'react';

// Shown when a page fails while loading. The details stay in the server log, not on the screen.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="signin">
      <div className="signin-card" role="alert">
        <div>
          <div className="row">
            <span className="brandmark" aria-hidden="true">CM</span>
            <div><div className="b">Competition Management System</div></div>
          </div>
          <h1 className="mt6" style={{ fontSize: 20 }}>Something went wrong</h1>
          <p className="xs muted mt2">The page could not be shown. Your work is safe. Try again, and if it keeps happening tell the organiser what you were doing.</p>
          {error.digest && <p className="xs muted mt2">Reference: <code>{error.digest}</code></p>}
          <div className="row mt4" style={{ gap: 8 }}>
            <button type="button" className="btn p" onClick={() => reset()}>Try again</button>
            <Link href="/" className="btn o">Go to the home page</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
