/** What each central role may do. The server checks this on every page load and every action. */
export const PLATFORM_ROLES = ['PlatformAdmin', 'PlatformModerator', 'PlatformSupport'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export type Permission =
  | 'overview.read'
  | 'campaigns.manage'
  | 'analytics.read'
  | 'workspaces.read'
  | 'workspaces.manage'
  | 'accounts.read'
  | 'accounts.manage'
  | 'accounts.signout'
  | 'accounts.export'
  | 'plans.manage'
  | 'content.read'
  | 'content.moderate'
  | 'jobs.read'
  | 'jobs.manage'
  | 'feedback.read'
  | 'feedback.manage'
  | 'pioneers.read'
  | 'pioneers.manage'
  | 'pioneers.export'
  | 'academy.manage'
  | 'privacy.manage'
  | 'announcements.manage'
  | 'emails.manage'
  | 'newsletters.manage'
  | 'ai.read'
  | 'prompts.manage'
  | 'audit.read'
  | 'approvals.decide'
  | 'service.manage'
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

/** Looks people up and helps them. Never credits, plans, roles, suspensions or personal data exports. */
const SUPPORT: readonly Permission[] = [
  'overview.read',
  'workspaces.read',
  'accounts.read',
  'accounts.signout',
  'feedback.read',
  'feedback.manage',
];

export const ROLE_LABEL: Record<PlatformRole, string> = {
  PlatformAdmin: 'Administrator',
  PlatformModerator: 'Moderator',
  PlatformSupport: 'Support',
};

/** Completes "They can …". Shown when giving access and on the no-access page. */
export const ROLE_ABOUT: Record<PlatformRole, string> = {
  PlatformAdmin: 'do everything here, including managing this team',
  PlatformModerator: 'review reports and public content, handle feedback and AI jobs, and view workspaces and Pioneers',
  PlatformSupport: 'look up accounts and workspaces, handle feedback and sign people out',
};

export function isPlatformRole(value: unknown): value is PlatformRole {
  return PLATFORM_ROLES.includes(value as PlatformRole);
}

/** An unknown role has no permissions. */
export function can(role: string, permission: Permission): boolean {
  if (role === 'PlatformAdmin') return true;
  if (role === 'PlatformModerator') return MODERATOR.includes(permission);
  return role === 'PlatformSupport' && SUPPORT.includes(permission);
}
