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
import { isUuid } from '@lessoncloud/db';
import { gatewayQuery, rowsToObjects } from '@lessoncloud/db/db-gateway';
import {
  READ_ONLY_API_ROLES,
  ROLE_PERMISSIONS,
  type AuthPrincipal,
  type Permission,
  type Role,
} from '@lessoncloud/types';

import { ACCESS_COOKIE } from '../lib/cookies';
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
  readonly avatarUrl?: string;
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
 * Every request passes through here and each database round trip is an HTTPS call, so the three
 * reads go together in one. Each is limited to the token's own tenant, as `withTenant` would.
 */
export async function hydratePrincipal(payload: AccessTokenPayload, allowWaiting = false): Promise<AuthPrincipal> {
  if (!isUuid(payload.tid)) throw new UnauthenticatedError('Invalid or expired token', 'TOKEN_INVALID');
  const [tenants, users, memberships] = await gatewayQuery([
    { sql: 'SELECT id, name, slug, kind, status FROM tenants WHERE id = ?', params: [payload.tid] },
    {
      sql: `SELECT id, email, full_name AS fullName, status, JSON_UNQUOTE(JSON_EXTRACT(learning_profile, '$.guardianConsent')) AS consent
        FROM users WHERE id = ? AND tenant_id = ?`,
      params: [payload.sub, payload.tid],
    },
    {
      sql: `SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id
        WHERE ur.user_id = ? AND ur.tenant_id = ?`,
      params: [payload.sub, payload.tid],
    },
  ]);
  const tenant = rowsToObjects<{ id: string; name: string; slug: string; kind: string; status: string }>(tenants!)[0];
  const user = rowsToObjects<{ id: string; email: string; fullName: string; status: string; consent: string | null }>(users!)[0];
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
  // A student under 18 whose parent or guardian hasn't agreed, refused, or withdrew (guardian-consent.ts).
  const closed = user.consent === 'waiting' || user.consent === 'refused' || user.consent === 'withdrawn' ? user.consent : null;
  if (closed && !allowWaiting) {
    throw new ForbiddenError('A parent or guardian needs to agree before this account can be used.', 'GUARDIAN_CONSENT_REQUIRED');
  }

  const roles = rowsToObjects<{ name: Role }>(memberships!).map((row) => row.name);
  if (roles.length === 0) {
    throw new ForbiddenError('No role in this workspace', 'NO_MEMBERSHIP');
  }

  return {
    userId: user.id,
    tenantId: tenant.id,
    tenantName: tenant.name,
    tenantKind: tenant.kind,
    tenantSlug: tenant.slug,
    email: user.email,
    fullName: user.fullName,
    roles,
    permissions: permissionsForRoles(roles),
    authMethod: 'jwt',
    isSuperAdmin: roles.includes('SuperAdmin'),
    readOnly: isReadOnly(roles),
    ...(closed ? { consent: closed } : {}),
  } satisfies AuthPrincipal;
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

export async function authPlugin(app: ApiApp, options: AuthPluginOptions): Promise<void> {
  app.decorateRequest('principal', undefined);

  app.decorate('signAccessToken', (payload: AccessTokenPayload) =>
    app.jwt.sign(payload as unknown as Record<string, unknown>, { expiresIn: options.accessTtl }),
  );

  // --- FR-2.2 onboarding identity -----------------------------------------
  app.decorate(
    'signOnboardingToken',
    (identity: { email: string; fullName: string; googleId: string; avatarUrl?: string; supabaseId?: string }) =>
      app.jwt.sign({ ...identity, typ: 'onboarding' as const }, { expiresIn: '30m' }),
  );

  app.decorate(
    'verifyOnboardingToken',
    (
      token: string | undefined,
    ): { email: string; fullName: string; googleId: string; avatarUrl?: string; supabaseId?: string } | null => {
      if (!token) return null;
      try {
        const payload = app.jwt.verify<{
          typ?: string;
          email?: string;
          fullName?: string;
          googleId?: string;
          avatarUrl?: string;
          supabaseId?: string;
        }>(token);
        if (payload.typ !== 'onboarding' || !payload.email || !payload.googleId) return null;
        return {
          email: payload.email,
          fullName: payload.fullName ?? payload.email,
          googleId: payload.googleId,
          ...(payload.avatarUrl ? { avatarUrl: payload.avatarUrl } : {}),
          ...(payload.supabaseId ? { supabaseId: payload.supabaseId } : {}),
        };
      } catch {
        // Expired or tampered: the caller restarts the SSO flow.
        return null;
      }
    },
  );

  const authenticate = (allowWaiting: boolean) => async (request: ApiRequest) => {
    const token = extractToken(request);
    if (!token) {
      throw new UnauthenticatedError('Authentication required', 'NO_TOKEN');
    }

    try {
      const payload = app.jwt.verify<AccessTokenPayload>(token);
      if (payload.typ !== 'access') {
        throw new UnauthenticatedError('Wrong token type', 'TOKEN_INVALID');
      }
      request.principal = await hydratePrincipal(payload, allowWaiting);
    } catch (error) {
      // Our own errors (suspended tenant, missing role, …) pass through as-is.
      if (error instanceof UnauthenticatedError || error instanceof ForbiddenError) throw error;
      throw new UnauthenticatedError('Invalid or expired token', 'TOKEN_INVALID');
    }
  };
  app.decorate('authenticate', authenticate(false));
  app.decorate('authenticateWaiting', authenticate(true));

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
    if (!extractToken(request)) return;
    try {
      await app.authenticate(request);
    } catch (error) {
      // Public pages stay readable, as for anyone who isn't signed in.
      if (!(error instanceof ForbiddenError && error.code === 'GUARDIAN_CONSENT_REQUIRED')) throw error;
      request.consentClosed = true;
    }
  });
}
