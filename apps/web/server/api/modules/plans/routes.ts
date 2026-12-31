/** POST /api/v1/plan-requests: asks the team for a paid plan, or to renew one. Never charges or changes anything. */
import { after } from 'next/server';
import { savePlanRequest } from '@lessoncloud/db/plan-requests';
import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';
import { ConflictError, ForbiddenError } from '../../lib/errors';
import { parseBody } from '../../lib/http';
import { alertTeam } from '../../lib/team-alerts';

const body = z.object({ plan: z.enum(['plus', 'pro']) }).strict();

export async function planRoutes(app: ApiApp): Promise<void> {
  app.post(
    '/plan-requests',
    { preHandler: app.authenticate, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (request) => {
      const p = request.principal!;
      if (p.authMethod !== 'jwt' || p.readOnly) throw new ForbiddenError();
      const saved = await savePlanRequest(p, parseBody(body, request.body).plan);
      if (saved === 'have') throw new ConflictError('You already have this plan.');
      if (saved === 'new') after(() => alertTeam('plan_requested'));
      return { requested: true };
    },
  );
}
