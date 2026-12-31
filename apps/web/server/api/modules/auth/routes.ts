import { sendTemplateEmail } from '../../lib/emails';
import { regionalRoutes } from './regional-settings';
import { accountCredits } from './credits';
import { creditHistory } from '../../lib/credit-ledger';
import { personalWorkspaceName } from '@/lib/workspace-name';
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
 *   PATCH /api/v1/auth/password       FR-2.7  change password with the current one or an email code
 *   POST  /api/v1/auth/password/code          email a code for a signed-in password change
 *   POST  /api/v1/auth/password/reset         forgotten password: email code + new password
 *   POST  /api/v1/auth/email-code             email a code before signup or a password reset
 *   GET   /api/v1/auth/sessions       FR-2.3  list active sessions
 *   POST  /api/v1/auth/invite/accept  FR-2.6  accept an invitation
 *
 * Browser responses set the access cookie (and, where applicable, a rotated
 * refresh cookie) rather than returning tokens in the body, per §2.5.
 */
import {
  acceptInviteSchema,
  changePasswordSchema,
  changePasswordWithCodeSchema,
  emailCodeSchema,
  loginSchema,
  requestEmailCodeSchema,
  resetPasswordSchema,
  registerSchema,
  switchTenantSchema,
  type AuthResponse,
  type SessionUser,
} from '@lessoncloud/types';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { consentReady } from '@lessoncloud/db/guardian-consent';
import { consentUnavailable, guardianFor, workspaceQuestions } from './workspace-profile';
import { askGuardianAtSignup } from '../consent/routes';
import type { ApiApp, ApiReply } from '@/server/api/lib/router';

import type { ApiEnv } from '../../env';
import {
  REFRESH_COOKIE,
  clearAuthCookies,
  clearOnboardingCookie,
  cookieSecurity,
  setAccessCookie,
  setRefreshCookie,
} from '../../lib/cookies';
import { parseDurationSeconds } from '../../lib/duration';
import { parseBody, requestContext } from '../../lib/http';
import { ServiceUnavailableError, ConflictError, ForbiddenError } from '../../lib/errors';
import { requireTerms } from './terms';
import { createMailer } from '../../lib/mail';
import { createTurnstile } from '../../lib/turnstile';
import { createEmailCodes } from './email-codes';
import {
  buildAuthService,
  loadMemberships,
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
  emailCode: { max: 5, timeWindow: '15 minutes' },
  codeCheck: { max: 10, timeWindow: '15 minutes' },
} as const;

const TEST_LIMITS = {
  login: { max: 1000, timeWindow: '1 minute' },
  register: { max: 1000, timeWindow: '1 hour' },
  refresh: { max: 1000, timeWindow: '1 minute' },
  emailCode: { max: 1000, timeWindow: '15 minutes' },
  codeCheck: { max: 1000, timeWindow: '15 minutes' },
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
  const turnstile = createTurnstile({
    secret: env.TURNSTILE_SECRET,
    hostnames: env.TURNSTILE_HOSTNAMES,
    publicOrigin: env.PUBLIC_WEB_ORIGIN,
    production: env.NODE_ENV === 'production',
  });
  const codes = createEmailCodes({ secret: env.JWT_REFRESH_SECRET, mailer: createMailer(env), env });
  const emailUnavailable = () =>
    new ServiceUnavailableError('Email codes are not available right now', 'MAIL_NOT_CONFIGURED');

  /** With email configured, a new password account must prove its email first. */
  async function verifySignupEmail(email: string, code: string | undefined) {
    if (!codes.enabled) return;
    if (!code)
      throw new ConflictError('Verify your email with the code we send you.', 'EMAIL_CODE_REQUIRED');
    await codes.consume(email, 'signup', code);
  }

  function clearSessionCookies(reply: ApiReply) {
    reply.clearCookie('void_platform_console', {
      path: '/api/v1',
      httpOnly: true,
      secure,
      sameSite: 'strict',
    });
    clearAuthCookies(reply, secure);
  }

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

  /** Best effort: a slow or failed email never holds up sign-up. */
  const welcome = (result: AuthenticatedResult) =>
    sendTemplateEmail(env, 'welcome', { email: result.session.email, name: result.session.fullName });

  // ------------------------------------------------------------------- register
  app.post('/register', { config: { rateLimit: limits.register } }, async (request, reply) => {
    const { emailCode, ...input } = parseBody(
      registerSchema.extend({ emailCode: emailCodeSchema.optional() }),
      request.body,
    );
    await verifySignupEmail(input.email, emailCode);
    const result = await auth.register(input, requestContext(request));
    await welcome(result);
    return completeAuth(reply, result, 201);
  });

  for (const path of ['/individuals', '/learners'])
    app.post(path, { config: { rateLimit: limits.register } }, async (request, reply) => {
      const input = parseBody(
        registerSchema.omit({ organizationName: true, organizationSlug: true }).extend({
          ...workspaceQuestions,
          persona: z.enum(['teacher', 'learner']).default('learner'),
          emailCode: emailCodeSchema.optional(),
        }),
        request.body,
      );
      requireTerms(input.termsVersion);
      if ((await loadMemberships(input.email)).length)
        throw new ConflictError(
          'This email already has an account. Sign in to continue.',
          'ACCOUNT_EXISTS',
        );
      const guardian = guardianFor(input, input.email);
      if (guardian && !(await consentReady())) throw consentUnavailable();
      await verifySignupEmail(input.email, input.emailCode);
      const result = await auth.register(
        {
          ...input,
          organizationName: personalWorkspaceName(input.fullName, input.persona),
          organizationSlug: `personal-${randomUUID()}`,
        },
        requestContext(request),
        input.persona,
      );
      if (guardian) await askGuardianAtSignup(env, result.session, guardian);
      else await welcome(result);
      return completeAuth(reply, result, 201);
    });

  // ---------------------------------------------------------------------- login
  app.post('/login', { config: { rateLimit: limits.login } }, async (request, reply) => {
    const input = parseBody(loginSchema, request.body);
    await turnstile.verify(input.turnstileToken, 'login', request.ip);
    const result = await auth.login(input, requestContext(request));

    if (isTenantChoice(result)) {
      // FR-1.4/FR-2.2: the client re-posts the same credentials with a tenantId.
      return reply.status(200).send(result);
    }
    return completeAuth(reply, result);
  });

  // ----------------------------------------------------------------- email code
  app.post('/email-code', { config: { rateLimit: limits.emailCode } }, async (request, reply) => {
    const input = parseBody(requestEmailCodeSchema, request.body);
    await turnstile.verify(
      input.turnstileToken,
      input.purpose === 'signup' ? 'signup' : 'password_reset',
      request.ip,
    );
    if (input.purpose === 'signup') {
      if ((await loadMemberships(input.email)).length)
        throw new ConflictError(
          'This email already has an account. Sign in to continue.',
          'ACCOUNT_EXISTS',
        );
      // Without email delivery (local development) signup goes ahead unverified.
      if (!codes.enabled) return reply.status(200).send({ sent: false });
      await codes.send(input.email, 'signup');
      return reply.status(202).send({ sent: true });
    }
    if (!codes.enabled) throw emailUnavailable();
    // Same answer whether or not the account exists, so this cannot test which emails are registered.
    const accounts = (await loadMemberships(input.email)).filter((m) => m.status === 'active');
    if (accounts.length) await codes.send(input.email, 'password_reset');
    return reply.status(202).send({ sent: true });
  });

  // ------------------------------------------------------------- password reset
  app.post(
    '/password/reset',
    { config: { rateLimit: limits.codeCheck } },
    async (request, reply) => {
      const input = parseBody(resetPasswordSchema, request.body);
      if (!codes.enabled) throw emailUnavailable();
      await codes.consume(input.email, 'password_reset', input.code);
      const revoked = await auth.setPasswordForVerifiedEmail(
        input.email,
        input.newPassword,
        'password_reset',
      );
      await sendTemplateEmail(env, 'password_changed', { email: input.email });
      clearSessionCookies(reply);
      return reply.status(200).send({
        sessionsRevoked: revoked,
        message: 'Password reset. Sign in with your new password.',
      });
    },
  );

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

  regionalRoutes(app);

  app.get('/credits', { preHandler: app.authenticate }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    return accountCredits(request.principal!);
  });

  app.get('/credits/history', { preHandler: app.authenticate }, async (request, reply) => {
    const p = request.principal!;
    if (p.authMethod !== 'jwt') throw new ForbiddenError();
    reply.header('Cache-Control', 'no-store');
    return { entries: await creditHistory(p) };
  });

  app.post('/credits/renew', { preHandler: app.authenticate }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    return accountCredits(request.principal!, true);
  });

  // ------------------------------------------------------------------------ /me
  app.get('/me', async (request, reply) => {
    if ((request.query as { optional?: string }).optional === 'true') {
      await app.optionalAuth(request);
      if (request.consentClosed) return reply.status(200).send(null);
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
      avatarUrl: memberships.find((m) => m.userId === principal.userId)?.avatarUrl ?? null,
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
      tenant: {
        id: principal.tenantId,
        name: principal.tenantName,
        slug: principal.tenantSlug,
        kind: principal.tenantKind,
      },
      authMethod: principal.authMethod,
      readOnly: principal.readOnly,
    });
  });

  // ----------------------------------------------------------- password change
  app.post(
    '/password/code',
    { config: { rateLimit: limits.emailCode } },
    async (request, reply) => {
      await app.authenticate(request);
      const principal = request.principal;
      if (!principal || principal.authMethod !== 'jwt')
        return reply.status(401).send({ code: 'UNAUTHENTICATED' });
      if (!codes.enabled) throw emailUnavailable();
      await codes.send(principal.email.toLowerCase(), 'password_change');
      return reply.status(202).send({ sent: true, email: principal.email });
    },
  );

  app.patch('/password', { config: { rateLimit: limits.codeCheck } }, async (request, reply) => {
    await app.authenticate(request);
    const principal = request.principal;
    if (!principal) return reply.status(401).send({ code: 'UNAUTHENTICATED' });

    let revoked: number;
    if (request.body && typeof request.body === 'object' && 'code' in request.body) {
      // A code sent to the account email proves ownership; it also lets a Google-only account
      // add a password.
      if (principal.authMethod !== 'jwt') return reply.status(401).send({ code: 'UNAUTHENTICATED' });
      const input = parseBody(changePasswordWithCodeSchema, request.body);
      const email = principal.email.toLowerCase();
      await codes.consume(email, 'password_change', input.code);
      revoked = await auth.setPasswordForVerifiedEmail(email, input.newPassword, 'password_changed');
    } else {
      const input = parseBody(changePasswordSchema, request.body);
      revoked = await auth.changePassword(principal, input);
    }
    await sendTemplateEmail(env, 'password_changed', { email: principal.email, name: principal.fullName });
    // FR-2.7 — the caller's own session is revoked too, so drop the cookies.
    clearSessionCookies(reply);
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
