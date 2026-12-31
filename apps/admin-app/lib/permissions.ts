/** What each central role may do. The server checks this on every page load and every action. */
export const PLATFORM_ROLES = ['PlatformAdmin', 'PlatformModerator'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export type Permission =
  | 'overview.read'
  | 'workspaces.read'
  | 'workspaces.manage'
  | 'accounts.read'
  | 'accounts.manage'
  | 'content.read'
  | 'content.moderate'
  | 'jobs.read'
  | 'jobs.manage'
  | 'feedback.read'
  | 'feedback.manage'
  | 'pioneers.read'
  | 'pioneers.manage'
  | 'pioneers.export'
  | 'privacy.manage'
  | 'announcements.manage'
  | 'emails.manage'
  | 'ai.read'
  | 'prompts.manage'
  | 'audit.read'
  | 'team.manage'
  | 'system.read';

const MODERATOR: readonly Permission[] = [
  'overview.read',
  'workspaces.read',
  'content.read',
  'content.moderate',
  'jobs.read',
  'jobs.manage',
  'feedback.read',
  'feedback.manage',
  'pioneers.read',
];

export const ROLE_LABEL: Record<PlatformRole, string> = {
  PlatformAdmin: 'Administrator',
  PlatformModerator: 'Moderator',
};

export function isPlatformRole(value: unknown): value is PlatformRole {
  return PLATFORM_ROLES.includes(value as PlatformRole);
}

/** An unknown role has no permissions. */
export function can(role: string, permission: Permission): boolean {
  if (role === 'PlatformAdmin') return true;
  return role === 'PlatformModerator' && MODERATOR.includes(permission);
}
