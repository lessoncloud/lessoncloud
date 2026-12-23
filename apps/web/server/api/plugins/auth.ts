/**
 * Authentication & authorization plugin (SRS §3.6, §3.7, FR-2.3–2.5).
 *
 * Two deliberate choices worth understanding:
 *
 * 1. **The principal is re-hydrated from the database on every request.** The JWT
 *    supplies identity (user + tenant), but roles and permissions are read fresh
 *    from `user_roles`. That is what makes FR-2.7 and FR-1.5 take effect
 *    immediately: a role change, a removed membership or a suspended tenant stops
 *    working on the very next request instead of when the token expires.
 * 2. **The permission set in the token is advisory only.** The authoritative
 *    matrix lives in `@/lib/types` (`ROLE_PERMISSIONS`), so a stale token can
 *    never widen access.
 */
import { withTenant } from '@lessoncloud/db';
import {
  READ_ONLY_API_ROLES,
  ROLE_PERMISSIONS,
  type AuthPrincipal,
  type Permission,
  type Role,
} from '@lessoncloud/types';

import { ACCESS_COOKIE } from '../lib/cookies';
import { devAuthIdentity, isLoopbackRequest, type DevAuthIdentity } from '../lib/dev-auth';
import { ForbiddenError, UnauthenticatedError } from '../lib/errors';
import type { ApiApp, ApiRequest } from '../lib/router';

export interface AccessTokenPayload {
  readonly sub: string;
  readonly tid: string;
  readonly roles: readonly Role[];
  readonly perms: readonly Permission[];
  /** Authentication method that produced the token (amr = auth-method reference). */
  readonly amr: 'password' | 'google' | 'invite';
  /** API key id, present when amr === 'apikey'. */
  readonly kid?: string;
  readonly typ: 'access';
  /**
   * The person's display name, used for attribution.
   */
  readonly name?: string;
}

/**
 * FR-2.2 — a first-time SSO user's verified Google identity, held for 30 minutes
 * while they choose a workspace. It is deliberately *not* an access token: it has
 * no tenant and carries no permissions.
 */
export interface OnboardingTokenPayload {
  readonly email: string;
  readonly fullName: string;
  readonly googleId: string;
  readonly supabaseId?: string;
  readonly typ: 'onboarding';
}

function extractToken(request: ApiRequest): string | null {
  const header = request.headers.authorization;
  if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
    const value = header.slice(7).trim();
    if (value.length > 0) return value;
  }

  const cookieValue = request.cookies[ACCESS_COOKIE];
  return typeof cookieValue === 'string' && cookieValue.length > 0 ? cookieValue : null;
}

/**
 * Reads the caller's current tenant, account state and membership.
 *
 * All three live in one tenant-scoped transaction, so RLS applies exactly as it
 * does for business queries.
 */
export async function hydratePrincipal(payload: AccessTokenPayload): Promise<AuthPrincipal> {
  return withTenant(payload.tid, async (db) => {
    const [tenant, user, memberships] = await Promise.all([
      db.tenant.findUnique({
        where: { id: payload.tid },
        select: { id: true, name: true, slug: true, status: true },
      }),
      db.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, email: true, fullName: true, status: true },
      }),
      db.userRole.findMany({
        where: { userId: payload.sub },
        select: { role: { select: { name: true } } },
      }),
    ]);

    if (!tenant) {
      throw new UnauthenticatedError('Workspace no longer exists', 'TENANT_NOT_FOUND');
    }
    if (tenant.status === 'suspended') {
      // FR-1.5: suspension must block API access immediately.
      throw new ForbiddenError('This workspace has been suspended', 'TENANT_SUSPENDED');
    }
    if (!user) {
      throw new UnauthenticatedError('Account no longer exists', 'ACCOUNT_NOT_FOUND');
    }
    if (user.status !== 'active') {
      throw new UnauthenticatedError('Account is not active', 'ACCOUNT_INACTIVE');
    }

    const roles = memberships.map((membership) => membership.role.name as Role);
    if (roles.length === 0) {
      throw new ForbiddenError('No role in this workspace', 'NO_MEMBERSHIP');
    }

    return {
      userId: user.id,
      tenantId: tenant.id,
      tenantName: tenant.name,
      tenantSlug: tenant.slug,
      email: user.email,
      fullName: user.fullName,
      roles,
      permissions: permissionsForRoles(roles),
      authMethod: 'jwt',
      isSuperAdmin: roles.includes('SuperAdmin'),
      readOnly: isReadOnly(roles),
    } satisfies AuthPrincipal;
  });
}

/** Throws unless the principal holds the permission (FR-2.4). */
export function assertPermission(
  principal: AuthPrincipal,
  permission: Permission,
  method: string,
): void {
  // Read-only roles may only use idempotent methods.
  if (principal.readOnly && !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) {
    throw new ForbiddenError('This token is read-only', 'READ_ONLY_TOKEN');
  }

  if (!principal.permissions.includes(permission)) {
    throw new ForbiddenError(`Missing permission: ${permission}`, 'INSUFFICIENT_PERMISSION', {
      required: permission,
      granted: principal.permissions,
    });
  }
}

export interface AuthPluginOptions {
  readonly accessTtl: string;
}

/** Union of every permission granted by the caller's roles in the active tenant. */
export function permissionsForRoles(roles: readonly Role[]): Permission[] {
  const granted = new Set<Permission>();
  for (const role of roles) {
    for (const permission of ROLE_PERMISSIONS[role]) granted.add(permission);
  }
  return [...granted];
}

/** Viewer-only memberships are limited to idempotent requests (§3.6). */
export function isReadOnly(roles: readonly Role[]): boolean {
  return roles.length > 0 && roles.every((role) => READ_ONLY_API_ROLES.includes(role));
}

/** Expand a local dev fixture identity into a full principal, with no database read. */
export function principalFromDevIdentity(identity: DevAuthIdentity): AuthPrincipal {
  const roles = [...identity.roles];
  return {
    userId: identity.userId,
    tenantId: identity.tenantId,
    roles,
    permissions: permissionsForRoles(roles),
    authMethod: 'jwt',
    isSuperAdmin: roles.includes('SuperAdmin'),
    readOnly: isReadOnly(roles),
    email: identity.email,
    fullName: identity.fullName,
    tenantName: identity.tenantName,
    tenantSlug: identity.tenantSlug,
  };
}

export async function authPlugin(app: ApiApp, options: AuthPluginOptions): Promise<void> {
  app.decorateRequest('principal', undefined);

  app.decorate('signAccessToken', (payload: AccessTokenPayload) =>
    app.jwt.sign(payload as unknown as Record<string, unknown>, { expiresIn: options.accessTtl }),
  );

  // --- FR-2.2 onboarding identity -----------------------------------------
  app.decorate(
    'signOnboardingToken',
    (identity: { email: string; fullName: string; googleId: string; supabaseId?: string }) =>
      app.jwt.sign({ ...identity, typ: 'onboarding' as const }, { expiresIn: '30m' }),
  );

  app.decorate(
    'verifyOnboardingToken',
    (
      token: string | undefined,
    ): { email: string; fullName: string; googleId: string; supabaseId?: string } | null => {
      if (!token) return null;
      try {
        const payload = app.jwt.verify<{
          typ?: string;
          email?: string;
          fullName?: string;
          googleId?: string;
          supabaseId?: string;
        }>(token);
        if (payload.typ !== 'onboarding' || !payload.email || !payload.googleId) return null;
        return {
          email: payload.email,
          fullName: payload.fullName ?? payload.email,
          googleId: payload.googleId,
          ...(payload.supabaseId ? { supabaseId: payload.supabaseId } : {}),
        };
      } catch {
        // Expired or tampered: the caller restarts the SSO flow.
        return null;
      }
    },
  );

  app.decorate('authenticate', async (request: ApiRequest) => {
    // Local development fixture: stand in a fixed fake user without any database call. Inert unless
    // NODE_ENV=development + DEV_AUTH_BYPASS=true, and only ever for a loopback request. See dev-auth.ts.
    const identity = devAuthIdentity();
    if (identity && isLoopbackRequest(request.headers)) {
      request.principal = principalFromDevIdentity(identity);
      return;
    }

    const token = extractToken(request);
    if (!token) {
      throw new UnauthenticatedError('Authentication required', 'NO_TOKEN');
    }

    try {
      const payload = app.jwt.verify<AccessTokenPayload>(token);
      if (payload.typ !== 'access') {
        throw new UnauthenticatedError('Wrong token type', 'TOKEN_INVALID');
      }
      request.principal = await hydratePrincipal(payload);
    } catch (error) {
      // Our own errors (suspended tenant, missing role, …) pass through as-is.
      if (error instanceof UnauthenticatedError || error instanceof ForbiddenError) throw error;
      throw new UnauthenticatedError('Invalid or expired token', 'TOKEN_INVALID');
    }
  });

  app.decorate(
    'requirePermission',
    (permission: Permission) =>
      async (request: ApiRequest): Promise<void> => {
        await app.authenticate(request);
        const principal = request.principal;
        if (!principal) throw new UnauthenticatedError();
        assertPermission(principal, permission, request.method);
      },
  );

  app.decorate('optionalAuth', async (request: ApiRequest): Promise<void> => {
    // The fixture has no token, so authenticate it explicitly when present (see authenticate above).
    if (devAuthIdentity() && isLoopbackRequest(request.headers)) {
      await app.authenticate(request);
      return;
    }
    if (!extractToken(request)) return;
    await app.authenticate(request);
  });
}
