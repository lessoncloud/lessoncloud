import { registrationEvent } from './api/lib/registration-event';
import { loadRootEnv } from '@lessoncloud/db/env';
import type { buildApp } from './api/app';
import type { ApiEnv } from './api/env';
import { ACCESS_COOKIE } from './api/lib/cookies';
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
  const needsDatabase =
    request.method !== 'GET' ||
    (!anonymousProbe &&
      pathname !== '/api/v1/auth/providers' &&
      pathname !== '/api/v1/auth/google/start');
  if (needsDatabase) {
    const { preflight } = await import('./api/app');
    try {
      await (databaseReady ??= preflight().catch((error) => {
        databaseReady = undefined;
        throw error;
      }));
    } catch (error) {
      // Say why in the response and the server log, without secrets: the gateway's own error
      // code (bad_signature, unknown_env…) or the HTTP status it answered with.
      const reason = String((error as Error)?.message ?? error)
        .replace(/https?:\/\/\S+/g, '[url]')
        .slice(0, 240);
      console.error('[api] database preflight failed:', reason);
      if (pathname === '/api/v1/auth/google/callback') {
        return new Response(null, {
          status: 302,
          headers: {
            Location: '/login?error=GOOGLE_SERVICE_UNAVAILABLE',
            'Cache-Control': 'no-store',
          },
        });
      }
      return Response.json(
        {
          // The shape every other API error has, so the page can show the message.
          statusCode: 503,
          code: 'DATABASE_UNAVAILABLE',
          message: 'LessonCloud can’t reach its database right now. Your saved work is safe. Try again in a few minutes.',
          error: { code: 'DATABASE_UNAVAILABLE', message: 'The database gateway did not answer.', reason },
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  }
  const response = await app.fetch(request);
  // Aggregate attempts only. No address, email, cookies or request body are recorded.
  if (request.method === 'POST' && ['/api/v1/auth/individuals', '/api/v1/auth/learners', '/api/v1/auth/google/complete'].includes(pathname)) {
    registrationEvent(response.ok ? 'signup_completed' : 'signup_failed');
  }
  return response;
}
