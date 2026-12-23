import { loadRootEnv } from '@lessoncloud/db/env';
import type { buildApp } from './api/app';
import type { ApiEnv } from './api/env';
import { ACCESS_COOKIE } from './api/lib/cookies';
import { devAuthEnabled, isLoopbackRequest } from './api/lib/dev-auth';
import { parseCookieHeader } from './api/lib/router';

let databaseReady: Promise<string[]> | undefined;
let appPromise: Promise<Awaited<ReturnType<typeof buildApp>>> | undefined;

async function getApi(): Promise<Awaited<ReturnType<typeof buildApp>>> {
  if (!appPromise) {
    appPromise = (async () => {
      loadRootEnv();
      const [{ loadEnv }, { buildApp }] = await Promise.all([
        import('./api/env'),
        import('./api/app'),
      ]);
      const env: ApiEnv = loadEnv();
      return buildApp(env);
    })().catch((error) => {
      appPromise = undefined;
      throw error;
    });
  }
  return appPromise;
}

export async function handleApiRequest(request: Request): Promise<Response> {
  const app = await getApi();
  const { pathname, searchParams } = new URL(request.url);
  // Let /me handle anonymous and refresh-only requests without a database round trip.
  const anonymousProbe =
    pathname === '/api/v1/auth/me' &&
    searchParams.get('optional') === 'true' &&
    !request.headers.has('authorization') &&
    !parseCookieHeader(request.headers.get('cookie') ?? undefined)[ACCESS_COOKIE];
  // Local dev fixture: skip the database preflight for loopback requests so the app works while the
  // gateway is unreachable. Inert outside development (see api/lib/dev-auth.ts). A fixture request is
  // served entirely from memory; a route that still reaches the database will fail there on its own.
  // The Google OAuth callback must always run its database preflight: it has no fixture path and
  // needs the gateway, so skipping the preflight would turn its graceful "service unavailable"
  // redirect into a raw 500. Let it keep the normal behaviour even under the dev fixture.
  const devFixture =
    devAuthEnabled() &&
    pathname !== '/api/v1/auth/google/callback' &&
    isLoopbackRequest({ host: request.headers.get('host') ?? undefined });
  const needsDatabase =
    !devFixture &&
    (request.method !== 'GET' ||
      (!anonymousProbe &&
        pathname !== '/api/v1/auth/providers' &&
        pathname !== '/api/v1/auth/google/start'));
  if (needsDatabase) {
    const { preflight } = await import('./api/app');
    try {
      await (databaseReady ??= preflight().catch((error) => {
        databaseReady = undefined;
        throw error;
      }));
    } catch (error) {
      if (pathname === '/api/v1/auth/google/callback') {
        return new Response(null, {
          status: 302,
          headers: {
            Location: '/login?error=GOOGLE_SERVICE_UNAVAILABLE',
            'Cache-Control': 'no-store',
          },
        });
      }
      throw error;
    }
  }
  return app.fetch(request);
}
