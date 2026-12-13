'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

/* Opens the sidebar as a drawer below 960px (proto.css: body.nav-open). Closes on navigation,
   Escape or a click on the backdrop. Focus moves into the drawer when it opens and back to the
   button when it closes. Above 960px the button and backdrop are hidden by CSS. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const path = usePathname();
  const close = useCallback((refocus = true) => { setOpen(false); if (refocus) btn.current?.focus(); }, []);

  useEffect(() => {
    document.body.classList.toggle('nav-open', open);
    if (!open) return;
    document.getElementById('sidebar')?.querySelector<HTMLElement>('a,button')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);

  useEffect(() => { setOpen(false); }, [path]); // a link was followed
  useEffect(() => () => document.body.classList.remove('nav-open'), []);

  return (
    <>
      <button ref={btn} type="button" className="btn ic o menubtn" aria-controls="sidebar" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">{open ? <path d="M18 6 6 18M6 6l12 12" /> : <path d="M4 6h16M4 12h16M4 18h16" />}</svg>
        <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
      </button>
      <div className="nav-backdrop" aria-hidden="true" onClick={() => close()} />
    </>
  );
}
