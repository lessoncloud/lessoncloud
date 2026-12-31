import { withTenant } from '@lessoncloud/db';
import { ForbiddenError } from '../../lib/errors';
import type { ApiApp } from '../../lib/router';

/** Accounts made before the welcome video existed already know their way around. */
const WELCOME_SINCE = '2026-12-31 00:00:00';

/** Whether to show the welcome video, remembered on the account so a second device doesn't repeat it. */
export function welcomeRoutes(app: ApiApp) {
  const auth = { preHandler: app.authenticate };
  app.get('/welcome', auth, async (request, reply) => {
    const p = request.principal!;
    reply.header('Cache-Control', 'private, no-store');
    if (p.authMethod !== 'jwt' || p.readOnly) return { show: false };
    return withTenant(p.tenantId, async (db) => {
      const rows = await db.$queryRaw<{ id: string }[]>`
        SELECT id FROM users
        WHERE id=${p.userId} AND tenant_id=${p.tenantId} AND status='active'
          AND created_at >= ${WELCOME_SINCE}
          AND JSON_EXTRACT(learning_profile,'$.welcomeSeenAt') IS NULL`;
      return { show: rows.length > 0 };
    });
  });

  app.post('/welcome/seen', auth, async (request, reply) => {
    const p = request.principal!;
    if (p.authMethod !== 'jwt' || p.readOnly) throw new ForbiddenError();
    const at = new Date().toISOString();
    // JSON_SET keeps every other key of the profile.
    await withTenant(p.tenantId, (db) => db.$executeRaw`
      UPDATE users SET learning_profile=JSON_SET(COALESCE(learning_profile, JSON_OBJECT()), '$.welcomeSeenAt', ${at})
      WHERE id=${p.userId} AND tenant_id=${p.tenantId} AND status='active'`);
    return reply.status(204).send();
  });
}
