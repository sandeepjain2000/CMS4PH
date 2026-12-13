'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function NavLink({ href, exact, count, countLabel, children }: { href: string; exact?: boolean; count?: number; countLabel?: string; children: React.ReactNode }) {
  const path = usePathname();
  const on = exact ? path === href : path === href || path.startsWith(href + '/');
  return (
    <Link className={'it' + (on ? ' on' : '')} href={href} aria-current={on ? 'page' : undefined}>
      <span className="nl">{children}</span>
      {!!count && <span className="cnt">{count}<span className="sr-only"> {countLabel}</span></span>}
    </Link>
  );
}
