import { digest } from '../platform/totp';
import { withPlatform } from '@lessoncloud/db';
/**
 * Authentication routes (SRS FR-2.1–2.7, §3.7).
 *
 *   POST  /api/v1/auth/register       FR-1.1  create workspace + first TenantAdmin
 *   POST  /api/v1/auth/login          FR-2.1  email/password (+ FR-1.4 tenant choice)
 *   POST  /api/v1/auth/refresh        FR-2.3  rotating refresh token
 *   POST  /api/v1/auth/logout         FR-2.3  revoke the current session
 *   POST  /api/v1/auth/logout-all     FR-2.7  revoke every session for the user
 *   POST  /api/v1/auth/tenant         FR-1.4  switch active workspace
 *   POST  /api/v1/auth/token          FR-2.5  API key → short-lived bearer token
 *   GET   /api/v1/auth/me             §6.1    session for the UI shell
 *   PATCH /api/v1/auth/password       FR-2.7  change password (kills sessions)
 *   GET   /api/v1/auth/sessions       FR-2.3  list active sessions
 *   POST  /api/v1/auth/invite/accept  FR-2.6  accept an invitation
 *
 * Browser responses set the access cookie (and, where applicable, a rotated
 * refresh cookie) rather than returning tokens in the body, per §2.5.
 */
import {
  acceptInviteSchema,
  changePasswordSchema,
  loginSchema,
  registerSchema,
  switchTenantSchema,
  type AuthResponse,
  type SessionUser,
} from '@lessoncloud/types';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ApiApp, ApiReply, ApiRequest } from '@/server/api/lib/router';

import type { ApiEnv } from '../../env';
import {
  REFRESH_COOKIE,
  clearAuthCookies,
  clearOnboardingCookie,
  cookieSecurity,
  setAccessCookie,
  setRefreshCookie,
} from '../../lib/cookies';
import { devAuthEnabled, devAuthIdentity, isLoopbackRequest } from '../../lib/dev-auth';
import { principalFromDevIdentity } from '../../plugins/auth';
import { parseDurationSeconds } from '../../lib/duration';
import { parseBody, requestContext } from '../../lib/http';
import {
  buildAuthService,
  loadVerifiedMemberships,
  type AuthenticatedResult,
  type TenantSelectionRequired,
} from './service';

/**
 * FR-2.1 — per-route limits on top of the global one, to blunt credential stuffing.
 *
 * Integration tests deliberately drive many auth flows from a single IP (every
 * request in `inject()` shares it), so the test environment uses limits that
 * cannot mask a functional regression. Production values are the ones above.
 */
const PROD_LIMITS = {
  login: { max: 10, timeWindow: '1 minute' },
  register: { max: 5, timeWindow: '1 hour' },
  refresh: { max: 60, timeWindow: '1 minute' },
} as const;

const TEST_LIMITS = {
  login: { max: 1000, timeWindow: '1 minute' },
  register: { max: 1000, timeWindow: '1 hour' },
  refresh: { max: 1000, timeWindow: '1 minute' },
} as const;

export interface AuthRoutesOptions {
  readonly env: ApiEnv;
}

export async function authRoutes(app: ApiApp, options: AuthRoutesOptions): Promise<void> {
  const { env } = options;
  const secure = cookieSecurity(env);
  const accessMaxAgeSeconds = parseDurationSeconds(env.JWT_ACCESS_TTL, 900);
  const refreshMaxAgeSeconds = parseDurationSeconds(env.JWT_REFRESH_TTL, 604_800);
  const limits = env.NODE_ENV === 'test' ? TEST_LIMITS : PROD_LIMITS;

  const auth = buildAuthService(app, env);

  /** Writes both cookies and shapes the JSON body (FR-2.3). */
  function completeAuth(
    reply: ApiReply,
    result: AuthenticatedResult,
    statusCode = 200,
  ): AuthResponse {
    setAccessCookie(reply, result.accessToken, {
      secure,
      sameSite: 'lax',
      maxAgeSeconds: accessMaxAgeSeconds,
    });
    if (result.refreshToken) {
      setRefreshCookie(reply, result.refreshToken, {
        secure,
        sameSite: 'lax',
        maxAgeSeconds: refreshMaxAgeSeconds,
      });
    }
    reply.status(statusCode);
    return { user: result.session, accessTokenExpiresIn: accessMaxAgeSeconds };
  }

  function isTenantChoice(
    value: AuthenticatedResult | TenantSelectionRequired,
  ): value is TenantSelectionRequired {
    return 'requiresTenantSelection' in value;
  }

  /**
   * Local development fixture (see lib/dev-auth.ts): a signed-in session for a fixed fake user,
   * built with no database call. Only reachable on a loopback request in a `development` process
   * with `DEV_AUTH_BYPASS=true`; returns null everywhere else.
   */
  function devFixtureResult(request: ApiRequest): AuthenticatedResult | null {
    const identity = devAuthIdentity();
    if (!identity || !isLoopbackRequest(request.headers)) return null;
    const principal = principalFromDevIdentity(identity);
    const session: SessionUser = {
      id: principal.userId,
      email: principal.email,
      fullName: principal.fullName,
      activeTenantId: principal.tenantId,
      tenants: [
        {
          id: principal.tenantId,
          name: principal.tenantName,
          slug: principal.tenantSlug,
          roles: [...principal.roles],
        },
      ],
      roles: [...principal.roles],
      permissions: [...principal.permissions],
    };
    const accessToken = app.signAccessToken({
      sub: principal.userId,
      tid: principal.tenantId,
      roles: [...principal.roles],
      perms: [...principal.permissions],
      amr: 'password',
      typ: 'access',
      name: principal.fullName,
    });
    return {
      session,
      accessToken,
      refreshToken: null,
      accessMaxAgeSeconds,
      refreshMaxAgeSeconds,
    };
  }

  // ------------------------------------------------------------------- register
  app.post('/register', { config: { rateLimit: limits.register } }, async (request, reply) => {
    const input = parseBody(registerSchema, request.body);
    const result = await auth.register(input, requestContext(request));
    return completeAuth(reply, result, 201);
  });

  for (const path of ['/individuals', '/learners'])
    app.post(path, { config: { rateLimit: limits.register } }, async (request, reply) => {
      const input = parseBody(
        registerSchema.omit({ organizationName: true, organizationSlug: true }).extend({
          ageBand: z.enum(['13-17', '18+']),
          persona: z.enum(['teacher', 'learner']).default('learner'),
        }),
        request.body,
      );
      const result = await auth.register(
        {
          ...input,
          organizationName: `${input.fullName}'s learning`.slice(0, 120),
          organizationSlug: `personal-${randomUUID()}`,
        },
        requestContext(request),
        input.persona,
      );
      return completeAuth(reply, result, 201);
    });

  // ---------------------------------------------------------------------- login
  app.post('/login', { config: { rateLimit: limits.login } }, async (request, reply) => {
    const fixture = devFixtureResult(request);
    if (fixture) return completeAuth(reply, fixture);

    const input = parseBody(loginSchema, request.body);
    const result = await auth.login(input, requestContext(request));

    if (isTenantChoice(result)) {
      // FR-1.4/FR-2.2: the client re-posts the same credentials with a tenantId.
      return reply.status(200).send(result);
    }
    return completeAuth(reply, result);
  });

  // -------------------------------------------------------------------- refresh
  app.post('/refresh', { config: { rateLimit: limits.refresh } }, async (request, reply) => {
    const token = request.cookies[REFRESH_COOKIE];
    try {
      const result = await auth.refresh(token, requestContext(request));
      return completeAuth(reply, result);
    } catch (error) {
      // A dead refresh cookie would otherwise be replayed on every page load. The router drops
      // cookies set before a throw, so the 401 is answered here to make the clear stick.
      const failure = error as { statusCode?: number; code?: string; message?: string };
      if (failure.statusCode !== 401) throw error;
      clearAuthCookies(reply, secure);
      return reply.status(401).send({
        code: failure.code ?? 'REFRESH_INVALID',
        message: failure.message ?? 'Session ended',
      });
    }
  });

  // --------------------------------------------------------------------- logout
  app.post('/logout', async (request, reply) => {
    await auth.logout(request.cookies[REFRESH_COOKIE]);
    const platformToken = request.cookies.void_platform_console;
    if (platformToken)
      await withPlatform((db) =>
        db.platformConsoleSession.deleteMany({ where: { tokenHash: digest(platformToken) } }),
      );
    reply.clearCookie('void_platform_console', {
      path: '/api/v1',
      httpOnly: true,
      secure,
      sameSite: 'strict',
    });
    clearAuthCookies(reply, secure);
    clearOnboardingCookie(reply, secure);
    return reply.status(204).send();
  });

  app.post('/logout-all', async (request, reply) => {
    await app.authenticate(request);
    const principal = request.principal;
    if (!principal) return reply.status(401).send({ code: 'UNAUTHENTICATED' });

    const revoked = await auth.logoutAll(principal);
    await withPlatform((db) =>
      db.platformConsoleSession.deleteMany({
        where: {
          OR: [
            { userId: principal.userId },
            ...(request.cookies.void_platform_console
              ? [{ tokenHash: digest(request.cookies.void_platform_console) }]
              : []),
          ],
        },
      }),
    );
    reply.clearCookie('void_platform_console', {
      path: '/api/v1',
      httpOnly: true,
      secure,
      sameSite: 'strict',
    });
    clearAuthCookies(reply, secure);
    return reply.status(200).send({ sessionsRevoked: revoked });
  });

  // ------------------------------------------------------------- tenant switch
  app.post('/tenant', async (request, reply) => {
    await app.authenticate(request);
    const principal = request.principal;
    if (!principal) return reply.status(401).send({ code: 'UNAUTHENTICATED' });

    const input = parseBody(switchTenantSchema, request.body);
    const result = await auth.switchTenant(principal, input.tenantId, requestContext(request));
    return completeAuth(reply, result);
  });

  // ------------------------------------------------------------------------ /me
  app.get('/me', async (request, reply) => {
    if ((request.query as { optional?: string }).optional === 'true') {
      await app.optionalAuth(request);
      if (!request.principal) {
        // The browser drops vs_access when it expires, but the refresh cookie (scoped to
        // /api/v1/auth, so it reaches this route) may still be good. Answering null here made
        // every public page look signed out fifteen minutes after sign-in; a 401 lets the
        // client rotate the refresh cookie and retry.
        if (request.cookies[REFRESH_COOKIE]) {
          return reply
            .status(401)
            .send({ code: 'ACCESS_EXPIRED', message: 'Access token expired; refresh to continue' });
        }
        return reply.status(200).send(null);
      }
    } else {
      await app.authenticate(request);
    }
    const principal = request.principal;
    if (!principal) return reply.status(401).send({ code: 'UNAUTHENTICATED' });

    // Local dev fixture: answer from the fixed principal without the membership database read.
    if (devAuthEnabled() && isLoopbackRequest(request.headers)) {
      const fixture = devFixtureResult(request)!;
      return reply.status(200).send({
        user: fixture.session,
        tenant: {
          id: principal.tenantId,
          name: principal.tenantName,
          slug: principal.tenantSlug,
        },
        authMethod: principal.authMethod,
        readOnly: principal.readOnly,
      });
    }

    // The workspace list is read on every call rather than carried in the token: a membership added
    // or removed elsewhere must show up without waiting for the access token to expire (FR-1.4).
    const memberships = await loadVerifiedMemberships({
      email: principal.email,
      userId: principal.userId,
      tenantId: principal.tenantId,
    });

    const session: SessionUser = {
      id: principal.userId,
      email: principal.email,
      fullName: principal.fullName,
      activeTenantId: principal.tenantId,
      tenants: memberships.map((membership) => ({
        id: membership.tenantId,
        name: membership.tenantName,
        slug: membership.tenantSlug,
        roles: membership.roles,
      })),
      roles: [...principal.roles],
      permissions: [...principal.permissions],
    };

    return reply.status(200).send({
      user: session,
      tenant: { id: principal.tenantId, name: principal.tenantName, slug: principal.tenantSlug },
      authMethod: principal.authMethod,
      readOnly: principal.readOnly,
    });
  });

  // ----------------------------------------------------------- password change
  app.patch('/password', async (request, reply) => {
    await app.authenticate(request);
    const principal = request.principal;
    if (!principal) return reply.status(401).send({ code: 'UNAUTHENTICATED' });

    const input = parseBody(changePasswordSchema, request.body);
    const revoked = await auth.changePassword(principal, input);
    // FR-2.7 — the caller's own session is revoked too, so drop the cookies.
    reply.clearCookie('void_platform_console', {
      path: '/api/v1',
      httpOnly: true,
      secure,
      sameSite: 'strict',
    });
    clearAuthCookies(reply, secure);
    return reply.status(200).send({
      sessionsRevoked: revoked,
      message: 'Password updated. All sessions were signed out.',
    });
  });

  // ---------------------------------------------------------------- sessions
  app.get('/sessions', async (request, reply) => {
    await app.authenticate(request);
    const principal = request.principal;
    if (!principal) return reply.status(401).send({ code: 'UNAUTHENTICATED' });

    const sessions = await auth.listSessions(principal);
    return reply.status(200).send({ sessions });
  });

  // ------------------------------------------------------------- invite accept
  app.post('/invite/accept', { config: { rateLimit: limits.login } }, async (request, reply) => {
    const input = parseBody(acceptInviteSchema, request.body);
    const result = await auth.acceptInvite(input, requestContext(request));
    clearOnboardingCookie(reply, secure);
    return completeAuth(reply, result, 201);
  });
}
