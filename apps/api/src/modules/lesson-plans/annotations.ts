import { withTenant } from '@void-space/db';
import { z } from 'zod';
import { ownedPlan } from './service';
import type { FastifyInstance } from 'fastify';
import type { ApiEnv } from '../../env';
import type { JobProducer } from '../../lib/jobs';
import { requirePrivateAuthor } from '../learning-hub/access';
export function lessonAnnotationRoutes(
  app: FastifyInstance,
  _options: { env: ApiEnv; producer: JobProducer },
) {
  app.post(
    '/learning/lesson-plans/:id/annotations',
    { preHandler: app.authenticate },
    async (request, reply) => {
      requirePrivateAuthor(request.principal!);
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      await withTenant(request.principal!.tenantId, (db) => ownedPlan(db, request.principal!, id));
      return reply.code(410).send({
        code: 'ANNOTATION_EDITOR_RETIRED',
        message:
          'The previous annotation editor has been removed. Saved lesson annotations are preserved.',
      });
    },
  );
}
