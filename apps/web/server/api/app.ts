import { assetStore } from '@lessoncloud/storage';
import { contentRoutes } from './modules/content/routes';
import { adminOrigin } from '@/lib/admin-origin';
import { platformRoutes } from './modules/platform/routes';
import { publicLessonRoutes } from './modules/lesson-plans/public';
import { learningWorkspaceRoutes } from './modules/learning-agent/workspace';
import { learningAgentRoutes } from './modules/learning-agent/routes';
import { privateLibraryRoutes } from './modules/learning-agent/library';
/** HTTP API application factory (SRS §3.1 "API-first"). */
import { MAX_ASSET_SIZE_BYTES, type HealthResponse } from '@lessoncloud/types';
import { ZodError } from 'zod';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { prisma } from '@lessoncloud/db';
import { switches } from '@lessoncloud/db/platform-switches';

import type { ApiEnv } from './env';
import { isAppError } from './lib/errors';
import { assertJsonBudget } from './lib/json-budget';
import type { JobDispatcher } from './lib/jobs';
import { rateLimitKey } from './lib/rate-limit-key';
import { createJobProducer } from './lib/producer';
import { switchGate } from './lib/switches';
import { createApiApp, type ApiApp } from './lib/router';
import { authPlugin } from './plugins/auth';
import { openApiPlugin } from './plugins/openapi';
import { auditRoutes } from './modules/audit/routes';
import { assetRoutes } from './modules/assets/routes';
import { jobRoutes } from './modules/jobs/routes';
import { notificationRoutes } from './modules/notifications/routes';
import { publishReminderRoutes } from './modules/notifications/publish-reminders';
import { planRoutes } from './modules/plans/routes';
import { reportRoutes } from './modules/reports/routes';
import { consentRoutes } from './modules/consent/routes';
import { activityRoutes } from './modules/activity/routes';
import { contactRoutes } from './modules/contact/routes';
import { feedbackRoutes } from './modules/feedback/routes';
import { pioneerRoutes } from './modules/pioneers/routes';
import { newsletterRoutes } from './modules/newsletter/routes';
import { thumbnailRoutes } from './modules/thumbnails/routes';
import { academyRoutes } from './modules/academy/routes';
import { sketchfabRoutes } from './modules/tools/sketchfab';
import { authRoutes } from './modules/auth/routes';
import { googleRoutes } from './modules/auth/google-routes';
import { tenantRoutes } from './modules/tenant/routes';
import { userRoutes } from './modules/users/routes';
import { learningAssetPickerRoutes } from './modules/learning/model-picker';
import { lessonPlanRoutes } from './modules/lesson-plans/routes';
import { learningHubRoutes } from './modules/learning-hub/routes';
import { analyticsRoutes } from './modules/analytics/routes';
import { voiceRoutes } from './modules/voice/routes';
import { configureCookieDomain } from './lib/cookies';

const API_VERSION = '2.0.0';

interface DependencyCheck {
  readonly status: 'up' | 'down' | 'disabled';
  readonly detail?: string;
}

async function checkDatabase(): Promise<DependencyCheck> {
  try {
    await prisma.$queryRawUnsafe('SELECT 1');
    return { status: 'up' };
  } catch (error) {
    return { status: 'down', detail: (error as Error).message };
  }
}

export interface BuildAppOptions {
  readonly dispatchJob?: JobDispatcher;
}

export async function buildApp(env: ApiEnv, options?: BuildAppOptions): Promise<ApiApp> {
  const app = createApiApp({
    logger: env.NODE_ENV !== 'test',
  });

  app.addHook('preValidation', async (request) => {
    // Multipart uploads and signed raw webhook bytes use their own limits/parsers.
    const contentType =
      typeof request.headers['content-type'] === 'string'
        ? request.headers['content-type'].split(';')[0]?.trim()
        : undefined;
    if (contentType === 'application/json' && !Buffer.isBuffer(request.body)) {
      assertJsonBudget(request.body);
    }
  });

  configureCookieDomain(env.COOKIE_DOMAIN);

  app.configureCors({
    // Academy and the admin portal both ask this site who is signed in.
    origins: [
      ...env.CORS_ORIGINS,
      env.NODE_ENV === 'development' ? 'http://localhost:3100' : 'https://academy.lessoncloud.app',
      adminOrigin(env.ADMIN_APP_ORIGIN),
    ],
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  // §3.1: the API is the only trusted boundary, so it rate-limits by default (NFR-SEC.6), and
  // FR-12.4 requires the bucket to follow the credential rather than the address on
  // bearer-authenticated calls. See `lib/rate-limit-key.ts` for the rule and why it is not inline.
  app.configureRateLimit({
    max: 300,
    timeWindow: '1 minute',
    allowList: (request) => request.url.startsWith('/api/v1/health'),
    keyGenerator: (request) =>
      rateLimitKey({ headers: request.headers, ip: request.ip ?? undefined }),
  });

  // Maintenance mode and paused features, set in the admin portal.
  app.configureGate(switchGate);

  app.configureJwt({
    secret: env.JWT_ACCESS_SECRET,
    defaultExpiresIn: env.JWT_ACCESS_TTL,
    allowedAlgorithms: ['HS256'],
  });

  await app.register(authPlugin, { accessTtl: env.JWT_ACCESS_TTL });

  // FR-3.1 — streamed multipart uploads with the 200 MB ceiling enforced at the parser
  // as well as while writing, so an oversized body is cut before it reaches memory.
  app.configureMultipart({
    fileSize: MAX_ASSET_SIZE_BYTES,
    files: 1,
    fields: 25,
    parts: 30,
  });

  // Dev/test-only discovery surface; the prose contract lives in docs/.
  await app.register(openApiPlugin, env);

  // Jobs are rows in MySQL that the AI PCs (Leo) claim through jobs.php; nothing runs here.
  const producer = createJobProducer(env, options?.dispatchJob);
  app.addHook('onClose', async () => {
    await producer.close();
  });

  // --- health ----------------------------------------------------------------
  const startedAt = Date.now();
  app.get('/api/v1/health', async (): Promise<HealthResponse> => {
    const [database, storage] = await Promise.all([checkDatabase(), checkObjectStorage()]);

    const dependencies = {
      database,
      storage,
    };

    const degraded = Object.values(dependencies).some((dependency) => dependency.status === 'down');

    return {
      status: degraded ? 'degraded' : 'ok',
      version: API_VERSION,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      dependencies,
    };
  });

  /** Asked by every page as it opens, so it is answered from the CDN and needs no sign-in. */
  app.get('/api/v1/status', async (_request, reply) => {
    const { maintenance } = await switches();
    reply.header('Cache-Control', 'public, max-age=0, s-maxage=15');
    return { maintenance };
  });

  // --- error handling --------------------------------------------------------

  app.setNotFoundHandler((request, reply) => {
    reply
      .status(404)
      .send(
        errorBody(
          request,
          404,
          'NOT_FOUND',
          'Route not found',
          `${request.method} ${request.url} is not a known route`,
        ),
      );
  });

  /**
   * One error envelope for every failure (FR-2.4): a stable machine-readable
   * `code`, a user-safe `message`, optional structured `details`, and the
   * correlation id. 5xx messages are never leaked to the caller.
   */
  // Development only: write each 5xx with its real cause to a log file and return the cause in
  // `details.debug`, so a failure seen in the browser can be traced. Production keeps the generic text.
  const developing = process.env.NODE_ENV === 'development';
  const devLog = join(tmpdir(), 'lessoncloud-api-errors.log');
  const debug = (request: { method: string; url: string }, error: unknown) => {
    if (!developing) return undefined;
    const failure = error instanceof Error ? error : new Error(String(error));
    const cause = failure.cause instanceof Error ? failure.cause.message : undefined;
    const entry = {
      at: new Date().toISOString(),
      route: `${request.method} ${request.url}`,
      message: failure.message,
      ...(cause ? { cause } : {}),
      stack: failure.stack?.split('\n').slice(0, 8).join('\n'),
    };
    try {
      appendFileSync(devLog, JSON.stringify(entry) + '\n');
    } catch {
      // Logging must never turn into a second failure.
    }
    return { debug: cause ? `${failure.message} (${cause})` : failure.message };
  };
  app.setErrorHandler((error, request, reply) => {
    if (isAppError(error)) {
      if (error.statusCode >= 500) {
        request.log.error({ err: error, code: error.code }, 'application error');
      } else {
        request.log.info({ code: error.code, statusCode: error.statusCode }, 'request rejected');
      }
      reply
        .status(error.statusCode)
        .send(
          errorBody(
            request,
            error.statusCode,
            error.code,
            error.expose ? error.message : 'Internal server error',
            error.statusCode >= 500 && developing
              ? { ...(error.details ?? {}), ...debug(request, error) }
              : error.details,
          ),
        );
      return;
    }

    if (error instanceof ZodError) {
      reply.status(400).send(
        errorBody(request, 400, 'VALIDATION_ERROR', 'Request validation failed', {
          issues: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        }),
      );
      return;
    }

    // Framework-level errors (body size/parse limits, rate limiting).
    const failure = error instanceof Error ? error : new Error('Unknown request failure');
    // The database went away in the middle of a request. Prisma wraps the gateway's error in its own.
    if (failure.message.includes('gateway_unreachable')) {
      request.log.error({ err: error }, 'database unreachable');
      reply
        .status(503)
        .send(
          errorBody(
            request,
            503,
            'DATABASE_UNAVAILABLE',
            'LessonCloud can’t reach its database right now. Your saved work is safe. Try again in a few minutes.',
            debug(request, error),
          ),
        );
      return;
    }
    const statusCode =
      'statusCode' in failure && typeof failure.statusCode === 'number' ? failure.statusCode : 500;
    const code =
      statusCode === 429
        ? 'RATE_LIMITED'
        : statusCode < 500
          ? 'code' in failure && typeof failure.code === 'string'
            ? failure.code
            : 'BAD_REQUEST'
          : 'INTERNAL_ERROR';

    if (statusCode >= 500) {
      request.log.error({ err: error }, 'unhandled error');
    }

    reply
      .status(statusCode)
      .send(
        errorBody(
          request,
          statusCode,
          code,
          statusCode >= 500 ? 'Internal server error' : failure.message,
          statusCode >= 500 ? debug(request, error) : undefined,
        ),
      );
  });

  // --- feature modules (§6.4) ----------------------------------------------
  await app.register(authRoutes, { prefix: '/api/v1/auth', env });
  await app.register(googleRoutes, { prefix: '/api/v1/auth', env });
  await app.register(userRoutes, { prefix: '/api/v1' });
  await app.register(platformRoutes, { prefix: '/api/v1', env });
  await app.register(tenantRoutes, { prefix: '/api/v1' });
  await app.register(auditRoutes, { prefix: '/api/v1' });
  await app.register(contentRoutes, { prefix: '/api/v1' });
  await app.register(assetRoutes, { prefix: '/api/v1', env, producer });
  await app.register(sketchfabRoutes, { prefix: '/api/v1', env });
  await app.register(notificationRoutes, { prefix: '/api/v1' });
  await app.register(publishReminderRoutes, { prefix: '/api/v1', env });
  await app.register(activityRoutes, { prefix: '/api/v1' });
  await app.register(contactRoutes, { prefix: '/api/v1', env });
  await app.register(feedbackRoutes, { prefix: '/api/v1' });
  await app.register(planRoutes, { prefix: '/api/v1' });
  await app.register(reportRoutes, { prefix: '/api/v1', env });
  await app.register(consentRoutes, { prefix: '/api/v1', env });
  await app.register(pioneerRoutes, { prefix: '/api/v1' });
  await app.register(newsletterRoutes, { prefix: '/api/v1', env });
  await app.register(thumbnailRoutes, { prefix: '/api/v1' });
  await app.register(voiceRoutes, { prefix: '/api/v1', env });
  await app.register(academyRoutes, { prefix: '/api/v1', env });
  // FR-6.5 — polling for any long-running operation, and FR-12.3 — API key management.
  await app.register(jobRoutes, { prefix: '/api/v1' });
  await app.register(learningAssetPickerRoutes, { prefix: '/api/v1', env, producer });
  await app.register(learningWorkspaceRoutes, { prefix: '/api/v1' });
  await app.register(learningAgentRoutes, { prefix: '/api/v1', env, producer });
  await app.register(privateLibraryRoutes, { prefix: '/api/v1', env });
  await app.register(publicLessonRoutes, { prefix: '/api/v1', env, producer });
  await app.register(lessonPlanRoutes, { prefix: '/api/v1', env, producer });
  await app.register(learningHubRoutes, { prefix: '/api/v1', env });
  await app.register(analyticsRoutes, { prefix: '/api/v1' });
  // §6.1 Public Catalog — the only unauthenticated surface, and the only one reading the
  // cross-tenant projection rather than tenant-scoped tables.

  return app;
}

/** Builds the single error shape every non-2xx response uses (see ApiErrorBody). */
function errorBody(
  request: { id: string },
  statusCode: number,
  code: string,
  message: string,
  details?: unknown,
): Record<string, unknown> {
  return {
    statusCode,
    error: statusName(statusCode),
    code,
    message,
    ...(details === undefined ? {} : { details }),
    requestId: String(request.id),
    timestamp: new Date().toISOString(),
  };
}

function statusName(statusCode: number): string {
  switch (statusCode) {
    case 400:
      return 'Bad Request';
    case 401:
      return 'Unauthorized';
    case 403:
      return 'Forbidden';
    case 404:
      return 'Not Found';
    case 409:
      return 'Conflict';
    case 413:
      return 'Payload Too Large';
    case 422:
      return 'Unprocessable Entity';
    case 429:
      return 'Too Many Requests';
    case 503:
      return 'Service Unavailable';
    default:
      return statusCode >= 500 ? 'Internal Server Error' : 'Error';
  }
}

/**
 * Validates that the API can safely talk to its dependencies, then returns the
 * list of startup warnings.
 */
export async function preflight(): Promise<string[]> {
  const warnings: string[] = [];

  // Hard failure: the MySQL gateway must answer before the API accepts traffic.
  const [row] = await prisma.$queryRawUnsafe<{ user: string }[]>('SELECT CURRENT_USER() AS user');
  warnings.push(`database user ${row?.user ?? 'unknown'} via the MySQL gateway`);
  return warnings;
}

async function checkObjectStorage() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      assetStore().ready(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), 2500);
      }),
    ]);
    return { status: 'up' as const };
  } catch {
    return { status: 'down' as const, detail: 'Object storage unavailable' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
