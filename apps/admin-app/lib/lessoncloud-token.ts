import { createHmac, timingSafeEqual } from 'node:crypto';

/** The web app's access cookie. With COOKIE_DOMAIN set there, it reaches this subdomain too. */
export const LESSONCLOUD_ACCESS_COOKIE = 'vs_access';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Checks a lessoncloud.app access token (HS256, signed with the web app's JWT_ACCESS_SECRET) and
 * returns its user id. Only a live cookie session counts: API-key tokens and anything expired,
 * malformed or signed with another algorithm are refused.
 */
export function verifyAccessToken(
  token: string | undefined,
  secret: string,
  now = Date.now(),
): { sub: string } | null {
  if (!token || token.length > 8192) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [head, body, signature] = parts as [string, string, string];
  try {
    const header = JSON.parse(Buffer.from(head, 'base64url').toString('utf8')) as { alg?: unknown };
    if (header.alg !== 'HS256') return null;
    const expected = createHmac('sha256', secret).update(`${head}.${body}`).digest();
    const given = Buffer.from(signature, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      sub?: unknown;
      typ?: unknown;
      exp?: unknown;
      kid?: unknown;
    };
    if (claims.typ !== 'access' || claims.kid !== undefined) return null;
    if (typeof claims.exp !== 'number' || claims.exp * 1000 <= now) return null;
    if (typeof claims.sub !== 'string' || !UUID.test(claims.sub)) return null;
    return { sub: claims.sub };
  } catch {
    return null;
  }
}
