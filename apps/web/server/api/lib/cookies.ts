/**
 * Authentication cookie handling (SRS FR-2.3, §2.5 constraint).
 *
 *   "Authentication tokens (JWT) MUST be short-lived (access token ≤ 15 minutes)
 *    with a rotating refresh token, and MUST be delivered only via httpOnly,
 *    Secure, SameSite=Lax cookies — never persisted in browser local/session
 *    storage."
 *
 * Both cookies are therefore httpOnly + Secure + SameSite=Lax and scoped to the
 * narrowest useful path: the refresh cookie is only ever sent to the auth
 * endpoints, so it never travels with ordinary API traffic.
 */
import type { ApiReply } from './router';

export const ACCESS_COOKIE = 'vs_access';
export const REFRESH_COOKIE = 'vs_refresh';
/** Short-lived proof-of-identity used by the SSO onboarding step (FR-2.2). */
export const ONBOARDING_COOKIE = 'vs_onboarding';
/** Anti-CSRF state for the Google OAuth redirect. */
export const OAUTH_STATE_COOKIE = 'vs_oauth_state';
/** Where to land after Google returns. A relative path, never an off-site URL. */
export const OAUTH_NEXT_COOKIE = 'vs_oauth_next';

export const REFRESH_COOKIE_PATH = '/api/v1/auth';

/**
 * The parent domain the sign-in cookies are shared with (e.g. `.lessoncloud.app`), so the Admin
 * app on admin.lessoncloud.app sees the same session. Unset means host-only cookies, as before.
 * Set once at start-up from COOKIE_DOMAIN.
 */
let sharedDomain: string | undefined;
export function configureCookieDomain(domain: string | undefined): void {
  sharedDomain = domain || undefined;
}

/**
 * Writes one auth cookie. With a shared domain it first expires any host-only copy left from before
 * sharing was switched on; otherwise the browser would send both and the stale one could win.
 */
function setShared(
  reply: ApiReply,
  name: string,
  value: string,
  options: ReturnType<typeof baseOptions>,
): void {
  if (sharedDomain) reply.clearCookie(name, { path: options.path, secure: options.secure, httpOnly: true, sameSite: options.sameSite });
  reply.setCookie(name, value, sharedDomain ? { ...options, domain: sharedDomain } : options);
}

function clearShared(reply: ApiReply, name: string, path: string, secure: boolean): void {
  reply.clearCookie(name, { path, secure, httpOnly: true, sameSite: 'lax' });
  if (sharedDomain) reply.clearCookie(name, { path, secure, httpOnly: true, sameSite: 'lax', domain: sharedDomain });
}

export interface CookieOptions {
  readonly secure: boolean;
  readonly sameSite: 'lax' | 'strict';
  readonly maxAgeSeconds: number;
  readonly path?: string;
}

function baseOptions(options: CookieOptions): {
  readonly httpOnly: boolean;
  readonly secure: boolean;
  readonly sameSite: 'lax' | 'strict';
  readonly path: string;
  readonly maxAge: number;
} {
  return {
    httpOnly: true,
    secure: options.secure,
    sameSite: options.sameSite,
    path: options.path ?? '/',
    maxAge: options.maxAgeSeconds,
  };
}

export function setAccessCookie(reply: ApiReply, token: string, options: CookieOptions): void {
  setShared(reply, ACCESS_COOKIE, token, baseOptions(options));
}

export function setRefreshCookie(reply: ApiReply, token: string, options: CookieOptions): void {
  setShared(reply, REFRESH_COOKIE, token, { ...baseOptions(options), path: REFRESH_COOKIE_PATH });
}

export function setOnboardingCookie(reply: ApiReply, token: string, options: CookieOptions): void {
  reply.setCookie(ONBOARDING_COOKIE, token, {
    ...baseOptions(options),
    path: '/api/v1/auth',
  });
}

export function clearAuthCookies(reply: ApiReply, secure: boolean): void {
  clearShared(reply, ACCESS_COOKIE, '/', secure);
  clearShared(reply, REFRESH_COOKIE, REFRESH_COOKIE_PATH, secure);
}

export function clearOnboardingCookie(reply: ApiReply, secure: boolean): void {
  reply.clearCookie(ONBOARDING_COOKIE, {
    path: '/api/v1/auth',
    secure,
    httpOnly: true,
    sameSite: 'lax',
  });
}

/**
 * Secure cookies are the default because FR-2.3 requires them; the escape hatch
 * exists only for a developer deliberately browsing the plain-http origin
 * (`COOKIE_SECURE=false` in .env).
 */
export function cookieSecurity(env: { COOKIE_SECURE?: boolean }): boolean {
  return env.COOKIE_SECURE ?? true;
}
