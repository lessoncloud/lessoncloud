/**
 * Local-only development sign-in fixture.
 *
 * When the cPanel SQL gateway is unreachable (for example the host's "One moment, please…" bot
 * challenge), the whole app is locked behind a login that cannot reach the database. This fixture
 * lets a developer work on the UI by standing in a fixed, fake signed-in user — WITHOUT any database
 * call — so the console renders and front-end work can continue.
 *
 * It is deliberately impossible to enable anywhere but a developer's own machine:
 *
 *   1. `NODE_ENV` must be exactly `development`. Vercel (preview and production) always builds with
 *      `NODE_ENV=production`, so this returns null there no matter what else is set. `loadEnv` also
 *      refuses to start a production build when the flag is on (belt and braces).
 *   2. `DEV_AUTH_BYPASS` must be exactly `true` in the environment. Absent by default.
 *   3. Every request is additionally checked to come from a loopback host (`isLoopbackRequest`); a
 *      request that arrived over a public hostname is never treated as the fixture.
 *
 * This writes nothing and grants no real access: there is no real session, token or row behind it.
 */
import type { Role } from '@lessoncloud/types';

/** A stable, obviously-fake identity. The ids are valid UUIDs so UUID-shaped checks still pass. */
const DEFAULTS = {
  userId: '00000000-0000-4000-8000-000000000001',
  tenantId: '00000000-0000-4000-8000-0000000000a1',
  email: 'dev@localhost',
  fullName: 'Local Dev',
  tenantName: 'Local Dev Workspace',
  tenantSlug: 'local-dev',
  roles: ['TenantAdmin', 'Creator'] as Role[],
} as const;

/** True only in a real local development process with the bypass explicitly turned on. */
export function devAuthEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.NODE_ENV === 'development' && env.DEV_AUTH_BYPASS === 'true';
}

function parseRoles(raw: string | undefined): Role[] {
  if (!raw) return [...DEFAULTS.roles];
  const roles = raw
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean) as Role[];
  return roles.length ? roles : [...DEFAULTS.roles];
}

export interface DevAuthIdentity {
  readonly userId: string;
  readonly tenantId: string;
  readonly roles: Role[];
  readonly email: string;
  readonly fullName: string;
  readonly tenantName: string;
  readonly tenantSlug: string;
}

/**
 * The fixture identity built from `DEV_AUTH_*` overrides, or null when the fixture is off. The
 * caller derives permissions from `roles` with the app's own role→permission map and must confirm
 * the request is loopback before trusting it. This module intentionally has no permission logic, so
 * it carries no dependency on the role matrix.
 */
export function devAuthIdentity(
  env: Record<string, string | undefined> = process.env,
): DevAuthIdentity | null {
  if (!devAuthEnabled(env)) return null;
  return {
    userId: env.DEV_AUTH_USER_ID || DEFAULTS.userId,
    tenantId: env.DEV_AUTH_TENANT_ID || DEFAULTS.tenantId,
    roles: parseRoles(env.DEV_AUTH_ROLES),
    email: env.DEV_AUTH_EMAIL || DEFAULTS.email,
    fullName: env.DEV_AUTH_NAME || DEFAULTS.fullName,
    tenantName: env.DEV_AUTH_TENANT_NAME || DEFAULTS.tenantName,
    tenantSlug: env.DEV_AUTH_TENANT_SLUG || DEFAULTS.tenantSlug,
  };
}

/**
 * True when the request reached us over a loopback hostname. This is the per-request guard that
 * keeps the fixture off anything served on a public host, independent of the environment flags.
 */
export function isLoopbackRequest(headers: Record<string, string | string[] | undefined>): boolean {
  const raw = headers.host;
  const host = (Array.isArray(raw) ? raw[0] : raw)?.toLowerCase() ?? '';
  // A bracketed IPv6 literal (`[::1]:3000`) or a host:port (`localhost:3000`); also a bare `::1`.
  const bracketed = host.match(/^\[(.+)\]/);
  const hostname = bracketed ? bracketed[1] : host.includes('::') ? host : host.replace(/:\d+$/, '');
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}
