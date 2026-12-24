import type { Event, Role } from '@/db/schema';

export function tabList(org: boolean, roles: Role[], e: Event) {
  const tabs: { href: string; label: string }[] = [{ href: `/events/${e.id}`, label: 'Overview' }];
  const seeTeams = org || roles.includes('faculty') || roles.includes('participant') || roles.includes('judge') || roles.includes('sponsor');
  if (seeTeams) tabs.push({ href: `/events/${e.id}/teams`, label: 'Teams' });
  if (org || roles.includes('participant') || roles.includes('faculty') || roles.includes('judge')) tabs.push({ href: `/events/${e.id}/submissions`, label: 'Submissions' });
  if (org || roles.includes('participant') || roles.includes('faculty')) tabs.push({ href: `/events/${e.id}/qa`, label: 'Q&A' });
  if (org || roles.includes('judge')) tabs.push({ href: `/events/${e.id}/judging`, label: 'Judging' });
  // Judges book slots here; a participant sees their own team's sessions and the Teams link
  if (org || roles.includes('judge') || roles.includes('participant')) tabs.push({ href: `/events/${e.id}/sessions`, label: 'Sessions' });
  tabs.push({ href: `/events/${e.id}/results`, label: 'Results' });
  if (org || roles.includes('participant')) tabs.push({ href: `/events/${e.id}/messages`, label: 'Messages' });
  tabs.push({ href: `/events/${e.id}/announce`, label: 'Announcements' });
  tabs.push({ href: `/events/${e.id}/venues`, label: 'Venues' });
  if (org || roles.includes('participant') || e.status === 'disclosed') tabs.push({ href: `/events/${e.id}/prizes`, label: 'Prizes' });
  if ((org && e.status !== 'draft') || roles.includes('participant')) tabs.push({ href: `/events/${e.id}/certificates`, label: 'Certificates' });
  tabs.push({ href: `/events/${e.id}/surveys`, label: 'Survey' });
  return tabs;
}
