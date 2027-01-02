import { NextResponse, type NextRequest } from 'next/server';
import { clientIp, ipAllowed } from './lib/ip';

/**
 * Runs before every page and action: the optional IP allow-list, a quick "no cookie, go and sign
 * in", and the security headers. It does not decide who is an administrator; every page and
 * action checks the session in the database (server/auth.ts).
 */
export function middleware(request: NextRequest) {
  // The daily jobs service (scripts/daily-jobs) has no fixed address and no cookie; the route checks CRON_SECRET itself.
  if (request.nextUrl.pathname === '/api/cron/checks') return secure(NextResponse.next());
  if (!ipAllowed(process.env.ADMIN_IP_ALLOWLIST, clientIp(request.headers)))
    return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });

  const { pathname } = request.nextUrl;
  const open = pathname === '/sign-in' || pathname.startsWith('/api/auth/');
  const signedIn = request.cookies.has('__Host-lc_admin') || request.cookies.has('lc_admin');
  if (!open && !signedIn) return secure(NextResponse.redirect(new URL('/sign-in', request.url)));

  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const dev = process.env.NODE_ENV === 'development';
  // The sign-in page renews the shared lessoncloud.app session there (see sign-in.tsx).
  let web = '';
  try {
    if (process.env.JWT_ACCESS_SECRET && process.env.PUBLIC_WEB_ORIGIN) web = ` ${new URL(process.env.PUBLIC_WEB_ORIGIN).origin}`;
  } catch {
    web = '';
  }
  const policy = [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://lessoncloud.app", // the logo in email previews
    "font-src 'self'",
    `connect-src 'self'${web}${dev ? ' ws: wss:' : ''}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  // Next.js reads the nonce from the request's policy and puts it on its own scripts.
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', policy);
  const response = secure(NextResponse.next({ request: { headers } }));
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

function secure(response: NextResponse) {
  const set = (name: string, value: string) => response.headers.set(name, value);
  set('Cache-Control', 'no-store');
  set('X-Frame-Options', 'DENY');
  set('X-Content-Type-Options', 'nosniff');
  set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  set('Referrer-Policy', 'no-referrer');
  set('Cross-Origin-Opener-Policy', 'same-origin');
  set('Cross-Origin-Resource-Policy', 'same-origin');
  set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (process.env.NODE_ENV === 'production') set('Strict-Transport-Security', 'max-age=31536000');
  return response;
}

export const config = { matcher: ['/((?!_next/static|_next/image|fonts/|logo/|favicon.ico).*)'] };
