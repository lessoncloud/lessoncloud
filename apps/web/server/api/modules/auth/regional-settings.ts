import { withTenant, type TenantClient } from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';
import { z } from 'zod';
import { defaults, languages, regions } from '../../../../lib/regional-options';
import { ForbiddenError } from '../../lib/errors';
import { parseBody } from '../../lib/http';
import type { ApiApp } from '../../lib/router';

const preferences = z.object({
  language: z.string().refine((v) => !v || languages.includes(v)),
  region: z.string().refine((v) => !v || regions.includes(v)),
  zone: z.string().max(100).refine((v) => {
    if (!v) return true;
    try {
      new Intl.DateTimeFormat('en', { timeZone: v });
      return true;
    } catch {
      return false;
    }
  }),
  date: z.enum(['short', 'medium', 'long']),
  clock: z.enum(['', '12', '24']),
}).strict();

const update = z.object({
  userId: z.string().uuid(),
  settings: preferences,
  migrate: z.boolean().default(false),
}).strict();

async function read(db: TenantClient, p: AuthPrincipal) {
  const [row] = await db.$queryRaw<{ settings: string | null }[]>`
    SELECT CAST(COALESCE(r.regional_settings, JSON_EXTRACT(u.learning_profile,'$.regionalSettings')) AS CHAR) AS settings
    FROM users u LEFT JOIN user_preferences r ON r.user_id=u.id
    WHERE u.id=${p.userId} AND u.tenant_id=${p.tenantId} AND u.status='active'`;
  if (!row) throw new ForbiddenError();
  const result = preferences.safeParse(row.settings ? JSON.parse(row.settings) : null);
  return result.success ? result.data : defaults;
}

export function regionalRoutes(app: ApiApp) {
  const auth = { preHandler: app.authenticate };
  app.get('/regional-settings', auth, async (request, reply) => {
    const p = request.principal!;
    if (p.authMethod !== 'jwt') throw new ForbiddenError();
    reply.header('Cache-Control', 'private, no-store');
    return withTenant(p.tenantId, (db) => read(db, p));
  });

  app.put('/regional-settings', auth, async (request, reply) => {
    const p = request.principal!;
    const input = parseBody(update, request.body);
    if (p.authMethod !== 'jwt' || p.readOnly || input.userId !== p.userId) throw new ForbiddenError();
    reply.header('Cache-Control', 'private, no-store');
    return withTenant(p.tenantId, async (db) => {
      // Only fill an absent preference during migration, even if two devices race.
      const settings = JSON.stringify(input.settings);
      await db.$executeRaw`
        UPDATE users u JOIN user_preferences r ON r.user_id=u.id
        SET r.regional_settings=JSON_EXTRACT(${settings}, '$'),
            u.learning_profile=JSON_SET(COALESCE(u.learning_profile, JSON_OBJECT()),
              '$.regionalSettings', JSON_EXTRACT(${settings}, '$')),
            u.updated_at=UTC_TIMESTAMP(3)
        WHERE u.id=${p.userId} AND u.tenant_id=${p.tenantId} AND u.status='active'
          AND (${input.migrate ? 1 : 0}=0 OR (r.regional_settings IS NULL
            AND JSON_EXTRACT(u.learning_profile,'$.regionalSettings') IS NULL))`;
      return read(db, p);
    });
  });
}
