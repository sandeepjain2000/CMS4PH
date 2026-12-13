/* Who can do what. One place to change it.
   Today the organiser and the platform owner are the same organisation, so the organiser has every
   permission, including the system ones. To separate them later, remove 'users.manage' and
   'system.settings' from the organiser's list below. Nothing else needs to change. */
import type { Role } from '@/db/schema';

export const PERMISSIONS = {
  'events.manage': 'Create and run events, teams, stages, judging and results',
  'forum.use': 'Read the discussion forum and post questions and replies',
  'forum.moderate': 'Approve or reject forum questions and replies',
  'users.manage': 'See all accounts, reset passwords, disable and enable accounts',
  'system.settings': 'Change system settings and restore the demo passwords',
} as const;
export type Permission = keyof typeof PERMISSIONS;

const ALL = Object.keys(PERMISSIONS) as Permission[];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  organiser: ALL,
  admin: ['users.manage', 'system.settings'],
  participant: ['forum.use'],
  faculty: ['forum.use'],
  judge: [],
  sponsor: [],
};

export const can = (u: { role: Role } | null | undefined, p: Permission) => !!u && ROLE_PERMISSIONS[u.role].includes(p);
