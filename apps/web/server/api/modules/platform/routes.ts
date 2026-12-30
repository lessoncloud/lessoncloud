import type { ApiApp } from '@/server/api/lib/router';
import { adminOrigin } from '@/lib/admin-origin';
import { withPlatform } from '@lessoncloud/db';
import type { ApiEnv } from '../../env';

/**
 * Whether to show the Admin Panel link, and where it goes. Administration itself is only in the
 * admin portal (apps/admin-app), which checks access again with its own sign-in.
 */
export async function platformRoutes(app: ApiApp, { env }: { env: ApiEnv }) {
  app.get('/platform/access', { preHandler: app.authenticate }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const access =
      request.principal!.authMethod === 'jwt'
        ? await withPlatform((db) =>
            db.platformAccess.findUnique({
              where: { userId: request.principal!.userId },
              select: { revokedAt: true },
            }),
          )
        : null;
    return {
      granted: !!access && !access.revokedAt,
      consoleUrl: adminOrigin(env.ADMIN_APP_ORIGIN),
    };
  });
}
