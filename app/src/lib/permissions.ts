/* Who can do what. One place to change it.
   Today the organiser and the platform owner (the super admin) are the same organisation, so for all practical
   purposes they are the same: the organiser has every permission, and the super admin has every permission that is
   not about running events.

   THE RULE: nothing may exist for the super admin that the organiser does not also have. Add a permission to the
   super admin only together with the organiser (the organiser gets all of them). `npm run test:permissions` checks it.
   To separate the two later, remove permissions from one list below. Nothing else needs to change. */
import type { Role } from '@/db/schema';

export const PERMISSIONS = {
  'events.manage': 'Create and run events, teams, stages, judging and results',
  'forum.use': 'Read the discussion forum and post questions and replies',
  'forum.moderate': 'Approve or reject forum questions and replies',
  'users.manage': 'See all accounts, reset passwords, disable and enable accounts',
  'system.settings': 'Change system settings and restore the demo passwords',
  'audit.view': 'See the audit trail (who did what, and when) with filters, and export it',
  'reports.view': 'See every team, member and status across all events, with filters and export',
  'users.proxy': 'Sign in as a faculty member, on their behalf (every action is audited)',
} as const;
export type Permission = keyof typeof PERMISSIONS;

const ALL = Object.keys(PERMISSIONS) as Permission[];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  organiser: ALL,
  admin: ['users.manage', 'system.settings', 'audit.view', 'reports.view', 'users.proxy'],
  participant: ['forum.use'],
  faculty: ['forum.use'],
  judge: [],
  sponsor: [],
};

export const can = (u: { role: Role } | null | undefined, p: Permission) => !!u && ROLE_PERMISSIONS[u.role].includes(p);
