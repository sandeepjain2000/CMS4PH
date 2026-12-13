'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Event, Role } from '@/db/schema';
import { tabList } from '@/lib/event-tabs';

export function EventNav({ event: e, org, roles }: { event: Event; org: boolean; roles: Role[] }) {
  const path = usePathname();
  const tabs = tabList(org, roles, e);
  return (
    <nav className="tabs" aria-label="Event sections" style={{ marginBottom: 16 }}>
      {tabs.map(t => {
        const on = t.href === `/events/${e.id}` ? path === t.href : path === t.href || path.startsWith(t.href + '/');
        return <Link key={t.href} href={t.href} className={'tab' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined} style={{ textDecoration: 'none' }}>{t.label}</Link>;
      })}
    </nav>
  );
}
