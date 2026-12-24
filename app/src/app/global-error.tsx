'use client';

// Last resort: used when even the page frame fails. It cannot rely on the site styles, so it is plain.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'Segoe UI, Arial, sans-serif', margin: 0, padding: 32, color: '#18181b' }}>
        <div role="alert" style={{ maxWidth: 480, margin: '10vh auto' }}>
          <h1 style={{ fontSize: 20 }}>Something went wrong</h1>
          <p style={{ color: '#52525b', fontSize: 14 }}>The system could not load. Your work is safe. Try again in a moment.</p>
          {error.digest && <p style={{ color: '#71717a', fontSize: 12 }}>Reference: {error.digest}</p>}
          <button type="button" onClick={() => reset()} style={{ background: '#18181b', color: '#fff', border: 0, borderRadius: 6, padding: '10px 16px', fontSize: 14, cursor: 'pointer' }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
