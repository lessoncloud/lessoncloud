import { annotationStudioDocumentSchema } from '@void-space/types';
import { withTenant, type Prisma } from '@void-space/db';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { requirePrivateAuthor } from '../learning-hub/access';
import { ConflictError, NotFoundError } from '../../lib/errors';
const params = z.object({ id: z.string().uuid() });
const update = z
  .object({ revision: z.number().int().nonnegative(), document: annotationStudioDocumentSchema })
  .strict();
export function annotationStudioRoutes(app: FastifyInstance) {
  const auth = { preHandler: app.authenticate };
  app.get('/learning/library/:id/studio', auth, async (request) => {
    const { id } = params.parse(request.params),
      p = request.principal!;
    const model = await withTenant(p.tenantId, (db) =>
      db.learningSource.findFirst({
        where: { id, ownerId: p.userId, mime: 'model/gltf-binary', status: 'ready' },
        select: { metadata: true },
      }),
    );
    if (!model) throw new NotFoundError('Private model');
    const meta = (model.metadata ?? {}) as Record<string, unknown>;
    return { revision: Number(meta.studioRevision ?? 0), document: meta.annotationStudio ?? null };
  });
  app.put(
    '/learning/library/:id/studio',
    { ...auth, bodyLimit: 3 * 1024 * 1024 },
    async (request) => {
      const { id } = params.parse(request.params),
        p = request.principal!;
      requirePrivateAuthor(p);
      const input = update.parse(request.body);
      return withTenant(p.tenantId, async (db) => {
        await db.$queryRaw`SELECT id FROM learning_sources WHERE id=${id}::uuid FOR UPDATE`;
        const model = await db.learningSource.findFirst({
          where: { id, ownerId: p.userId, mime: 'model/gltf-binary', status: 'ready' },
        });
        if (!model) throw new NotFoundError('Private model');
        const metadata = (model.metadata ?? {}) as Record<string, unknown>,
          revision = Number(metadata.studioRevision ?? 0);
        if (revision !== input.revision)
          throw new ConflictError(
            'This studio was updated elsewhere. Reopen it before saving your changes.',
          );
        await db.learningSource.update({
          where: { id },
          data: {
            metadata: {
              ...metadata,
              annotationStudio: input.document,
              studioRevision: revision + 1,
            } as Prisma.InputJsonValue,
          },
        });
        return { revision: revision + 1, document: input.document };
      });
    },
  );
}
