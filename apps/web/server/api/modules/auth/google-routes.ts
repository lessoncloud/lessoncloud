import { campaignSignup } from '../../lib/campaign';
import { registrationEvent } from '../../lib/registration-event';
/**
 * Google SSO routes (FR-2.2).
 *
 *   GET  /api/v1/auth/google/start      redirect to Google's consent screen
 *   GET  /api/v1/auth/google/callback   exchange the code, then either sign in or
 *                                       park the identity for onboarding
 *   POST /api/v1/auth/google/complete   create a workspace for a first-time user
 *   GET  /api/v1/auth/providers         which login methods this deployment offers
 *
 * `state` is verified against a SameSite=Lax, httpOnly cookie before the code is
 * exchanged, so a cross-site login-CSRF cannot complete the flow.
 */
import { sendTemplateEmail } from '../../lib/emails';
import { type AuthResponse, type SessionUser } from '@lessoncloud/types';
import { z } from 'zod';
import { consentReady } from '@lessoncloud/db/guardian-consent';
import { askGuardianAtSignup } from '../consent/routes';
import { consentUnavailable, guardianFor, workspaceSchema, subscribeAtSignup } from './workspace-profile';
import { requireTerms } from './terms';
import type { ApiApp, ApiReply } from '@/server/api/lib/router';

import type { ApiEnv } from '../../env';
import {
  ACCESS_COOKIE,
  OAUTH_NEXT_COOKIE,
  OAUTH_STATE_COOKIE,
  ONBOARDING_COOKIE,
  clearOnboardingCookie,
  cookieSecurity,
  setAccessCookie,
  setOnboardingCookie,
  setRefreshCookie,
} from '../../lib/cookies';
import { parseDurationSeconds } from '../../lib/duration';
import { isAppError, UnauthenticatedError } from '../../lib/errors';
import { parseBody, requestContext } from '../../lib/http';
import { createGoogleSsoService, type OnboardingIdentity } from './google';
import { buildAuthService, type AuthService, type AuthenticatedResult } from './service';

const ONBOARDING_TTL_SECONDS = 30 * 60;
const MAX_PENDING_STATES = 4;
const STATE_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

function readStates(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  return value.split('.').filter((item) => STATE_PATTERN.test(item));
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.split(',')[0]?.trim() || undefined;
}

/**
 * The page Google returns to is a browser navigation, so the destination has to
 * be a path on our own site. `//evil.example` is protocol-relative and would
 * leave the product.
 */
export function safeOAuthNext(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 200) return '/workspace';
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/workspace';
  if (value.startsWith('/login')) return '/workspace';
  return value;
}

function webOrigin(redirectUri: string): string {
  return new URL(redirectUri).origin;
}

export interface GoogleRoutesOptions {
  readonly env: ApiEnv;
}

export async function googleRoutes(app: ApiApp, options: GoogleRoutesOptions): Promise<void> {
  const { env } = options;
  const secure = cookieSecurity(env);
  const accessMaxAgeSeconds = parseDurationSeconds(env.JWT_ACCESS_TTL, 900);
  const refreshMaxAgeSeconds = parseDurationSeconds(env.JWT_REFRESH_TTL, 604_800);

  // Same service instance wiring as password login: one TTL policy, one signer.
  const auth: AuthService = buildAuthService(app, env);
  const google = createGoogleSsoService({ env, auth });

  function completeAuth(reply: ApiReply, result: AuthenticatedResult): AuthResponse {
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
    clearOnboardingCookie(reply, secure);
    return { user: result.session as SessionUser, accessTokenExpiresIn: accessMaxAgeSeconds };
  }

  app.get('/google/start', async (request, reply) => {
    const next = safeOAuthNext((request.query as { next?: unknown }).next);
    // The state cookie must be set on the host Google returns to. A sign-in begun on an alias
    // (www, a preview URL, the git-branch URL) would otherwise come back without its cookie.
    const canonical = env.GOOGLE_REDIRECT_URI ? new URL(env.GOOGLE_REDIRECT_URI) : null;
    const host =
      firstHeader(request.headers['x-forwarded-host']) ?? firstHeader(request.headers.host);
    if (canonical && host && host.toLowerCase() !== canonical.host.toLowerCase()) {
      const target = new URL('/api/v1/auth/google/start', canonical.origin);
      target.searchParams.set('next', next);
      return reply.redirect(target.toString(), 302);
    }
    const { url, state } = google.startUrl();
    const cookieBase = { httpOnly: true, secure, sameSite: 'lax' as const, path: '/api/v1/auth' };
    // Keep the few most recent attempts so a second tab or a double click does not void the first.
    const pending = [state, ...readStates(request.cookies[OAUTH_STATE_COOKIE])].slice(
      0,
      MAX_PENDING_STATES,
    );
    reply.setCookie(OAUTH_STATE_COOKIE, pending.join('.'), { ...cookieBase, maxAge: 600 });
    reply.setCookie(OAUTH_NEXT_COOKIE, next, { ...cookieBase, maxAge: 600 });
    // Redirect the browser straight to Google.
    return reply.redirect(url, 302);
  });

  function loginError(reply: ApiReply, message: string, code: string) {
    // Unconfigured deployments keep the JSON the suite asserts on. A configured
    // one is a browser coming back from Google, and a JSON body there is a dead end.
    if (!google.isConfigured() || !env.GOOGLE_REDIRECT_URI) {
      throw new UnauthenticatedError(message, code);
    }
    const origin = webOrigin(env.GOOGLE_REDIRECT_URI);
    return reply.redirect(`${origin}/login?error=${encodeURIComponent(code)}`, 302);
  }

  app.get('/google/callback', async (request, reply) => {
    const query = request.query as { code?: string; state?: string; error?: string };

    if (query.error) {
      return loginError(reply, `Google sign-in was cancelled (${query.error})`, 'GOOGLE_CANCELLED');
    }
    if (!query.code || !query.state) {
      return loginError(reply, 'Missing code or state from Google', 'GOOGLE_BAD_CALLBACK');
    }

    const pendingStates = readStates(request.cookies[OAUTH_STATE_COOKIE]);
    if (!pendingStates.includes(query.state)) {
      // A replayed callback after a completed sign-in (back button, refresh) is not an attack:
      // the browser already holds a session, so continue to the workspace instead of failing.
      if (request.cookies[ACCESS_COOKIE] && env.GOOGLE_REDIRECT_URI) {
        return reply.redirect(`${webOrigin(env.GOOGLE_REDIRECT_URI)}/workspace`, 302);
      }
      // Login-CSRF attempt, or a stale callback.
      return loginError(reply, 'OAuth state mismatch', 'GOOGLE_STATE_MISMATCH');
    }
    const remaining = pendingStates.filter((value) => value !== query.state);
    if (remaining.length) {
      reply.setCookie(OAUTH_STATE_COOKIE, remaining.join('.'), {
        path: '/api/v1/auth',
        secure,
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 600,
      });
    } else {
      reply.clearCookie(OAUTH_STATE_COOKIE, {
        path: '/api/v1/auth',
        secure,
        httpOnly: true,
        sameSite: 'lax',
      });
    }

    let result: AuthenticatedResult | OnboardingIdentity;
    try {
      result = await google.exchangeCode(query.code, requestContext(request), query.state);
    } catch (error) {
      if (isAppError(error) && error.statusCode < 500) {
        return loginError(reply, error.message, error.code);
      }
      throw error;
    }

    const origin = webOrigin(env.GOOGLE_REDIRECT_URI!);
    const next = safeOAuthNext(request.cookies[OAUTH_NEXT_COOKIE]);
    reply.clearCookie(OAUTH_NEXT_COOKIE, {
      path: '/api/v1/auth',
      secure,
      httpOnly: true,
      sameSite: 'lax',
    });

    // No membership yet → FR-2.2's "prompt for tenant selection/creation".
    if ('googleId' in result) {
      registrationEvent('signup_started');
      const token = app.signOnboardingToken(result);
      setOnboardingCookie(reply, token, {
        secure,
        sameSite: 'lax',
        maxAgeSeconds: ONBOARDING_TTL_SECONDS,
      });
      const onboard = new URL('/login/google', origin);
      onboard.searchParams.set('next', next);
      return reply.redirect(onboard.toString(), 302);
    }

    completeAuth(reply, result);
    return reply.redirect(`${origin}${next}`, 302);
  });

  app.post('/google/complete', async (request, reply) => {
    const identity = app.verifyOnboardingToken(request.cookies[ONBOARDING_COOKIE]);
    if (!identity) {
      throw new UnauthenticatedError(
        'Your Google sign-in has expired; please start again',
        'ONBOARDING_EXPIRED',
      );
    }

    // The same shape as self-service signup minus the password (FR-1.1 via SSO).
    const input = parseBody(googleOnboardingSchema, request.body);
    requireTerms(input.termsVersion);

    const guardian = guardianFor(input, identity.email);
    if (guardian && !(await consentReady())) throw consentUnavailable();
    const result = await google.completeOnboarding(identity, input, requestContext(request));
    if (!guardian && input.persona === 'teacher') {
      const receipt = campaignSignup(env.JWT_ACCESS_SECRET, result.session.id, request.headers);
      if (receipt) reply.header('x-lc-first', receipt);
    }
    await subscribeAtSignup(result.session.id, input, guardian);
    if (guardian) await askGuardianAtSignup(env, result.session, guardian);
    else await sendTemplateEmail(env, 'welcome', { email: result.session.email, name: result.session.fullName });
    return reply.status(201).send(completeAuth(reply, result));
  });

  /** Small helper the web app calls to decide whether to show the Google button. */
  app.get('/providers', async (_request, reply) => {
    return reply.status(200).send({
      password: true,
      google: google.isConfigured(),
      googleClientId: google.isConfigured() ? env.GOOGLE_CLIENT_ID : null,
      emailCodes: Boolean(
        env.Microsoft_Graph_API_Tenant_ID &&
          env.Microsoft_Graph_API_Client_ID &&
          env.Microsoft_Graph_API_Client_Secret &&
          env.Microsoft_Graph_API_Platform_EMAIL,
      ),
    });
  });
}

export const googleOnboardingSchema = workspaceSchema.extend({
  /** The Terms of Service version the person ticked; written to the audit log. */
  termsVersion: z.string().max(20).optional(),
});

export type { OnboardingIdentity };
