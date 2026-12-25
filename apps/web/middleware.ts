import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE } from './lib/cookies';

/**
 * - `/`: a signed-in browser goes straight to its workspace Home instead of the landing page. A
 *   present (even expired) access cookie counts; the workspace refreshes an expired token itself.
 * - `/workspace/*`: preserve workspace links and QR destinations through the server-side sign-in gate.
 */
export function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === '/') {
    if (request.cookies.has(ACCESS_COOKIE)) {
      return NextResponse.redirect(new URL('/workspace', request.url));
    }
    return NextResponse.next();
  }
  const headers = new Headers(request.headers);
  // Always overwrite the incoming value; it must describe this request.
  headers.set('x-void-request-path', `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ['/', '/workspace/:path*'] };
