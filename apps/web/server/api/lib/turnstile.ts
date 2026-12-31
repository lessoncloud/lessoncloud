/**
 * Cloudflare Turnstile server-side check. With no TURNSTILE_SECRET the check is skipped, so local
 * development and API clients keep working where no widget is configured.
 *
 * A token counts only when Cloudflare says it is valid, it was issued for the action of the form
 * that sent it (a sign-in token cannot be spent on a password reset), and the widget ran on one of
 * our hostnames. Tokens are single-use; Cloudflare rejects a replay.
 */
import { ForbiddenError, ServiceUnavailableError } from './errors';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** One action per protected form; the browser widget is rendered with the same value. */
export type TurnstileAction = 'login' | 'signup' | 'password_reset' | 'contact';

export function createTurnstile(options: {
  secret: string | undefined;
  /** TURNSTILE_HOSTNAMES: comma-separated hostnames the widget may run on. */
  hostnames: string | undefined;
  /** Fallback when TURNSTILE_HOSTNAMES is unset: this origin's hostname. */
  publicOrigin: string;
  production: boolean;
}) {
  const { secret } = options;
  const allowed = new Set(
    (options.hostnames ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
  if (!allowed.size) {
    try {
      allowed.add(new URL(options.publicOrigin).hostname.toLowerCase());
    } catch {
      // An unparsable origin leaves the list empty, and every token is refused below.
    }
    if (!options.production) for (const host of ['localhost', '127.0.0.1']) allowed.add(host);
  }
  // A production allowlist never accepts tokens solved on a developer machine.
  if (options.production) for (const host of ['localhost', '127.0.0.1']) allowed.delete(host);

  const refused = () =>
    new ForbiddenError('The security check expired. Try again.', 'TURNSTILE_FAILED');

  return {
    enabled: Boolean(secret),
    async verify(token: unknown, action: TurnstileAction, ip?: string): Promise<void> {
      if (!secret) return;
      if (typeof token !== 'string' || !token || token.length > 2048)
        throw new ForbiddenError('Complete the security check and try again.', 'TURNSTILE_REQUIRED');
      if (!allowed.size) throw refused();
      let result: { success?: boolean; action?: string; hostname?: string };
      try {
        const response = await fetch(VERIFY_URL, {
          method: 'POST',
          body: new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error(`siteverify HTTP ${response.status}`);
        result = (await response.json()) as typeof result;
      } catch {
        throw new ServiceUnavailableError('The security check is unavailable', 'TURNSTILE_UNAVAILABLE');
      }
      if (
        result.success !== true ||
        result.action !== action ||
        !allowed.has(String(result.hostname ?? '').toLowerCase())
      )
        throw refused();
    },
  };
}

export type Turnstile = ReturnType<typeof createTurnstile>;
