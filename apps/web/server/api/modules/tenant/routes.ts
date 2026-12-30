/**
 * Tenant routes (FR-1.4, FR-1.5, FR-14.1, FR-14.3).
 *
 *   GET   /api/v1/tenant                     current workspace + settings + counts
 *   PATCH /api/v1/tenant/settings            update upload defaults   (tenant:manage)
 */
import { tenantSettingsSchema } from '@lessoncloud/types';
import type { ApiApp, ApiRequest } from '@/server/api/lib/router';

import { parseBody } from '../../lib/http';
import { createTenantsService } from './service';

export async function tenantRoutes(app: ApiApp): Promise<void> {
  const tenants = createTenantsService();
  function principalOf(request: ApiRequest) {
    const principal = request.principal;
    if (!principal) throw new Error('[tenant] principal missing after authenticate()');
    return principal;
  }

  app.get('/tenant', { preHandler: app.authenticate }, async (request, reply) => {
    return reply.status(200).send({ tenant: await tenants.detail(principalOf(request)) });
  });

  // `tenant:manage` is SuperAdmin-only in the §3.6 matrix.
  app.patch(
    '/tenant/settings',
    { preHandler: app.requirePermission('tenant:manage-users') },
    async (request, reply) => {
      const input = parseBody(tenantSettingsSchema, request.body);
      const settings = await tenants.updateSettings(principalOf(request), input);
      return reply.status(200).send({ settings });
    },
  );
}
