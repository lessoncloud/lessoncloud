import { isDeepStrictEqual } from 'node:util';
import { sketchfabStudioDocument } from '@/lib/sketchfab-studio-document';
import { modelClient, sourceLink } from './model-storage';
import { sharedDocument, saveShared } from './model-annotations';
import type { ApiEnv } from '../../env';
import { annotationStudioDocumentSchema } from '@lessoncloud/types';
import { withTenant, type Prisma } from '@lessoncloud/db';
import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';
import { requirePrivateAuthor } from '../learning-hub/access';
import { ConflictError, NotFoundError } from '../../lib/errors';
const params = z.object({ id: z.string().uuid() });
const update = z
  .object({
    shared: z.boolean().optional(),
    initializeOnly: z.literal(true).optional(),
    revision: z.number().int().nonnegative(),
    document: annotationStudioDocumentSchema,
  })
  .strict();
export function annotationStudioRoutes(app: ApiApp, env: ApiEnv) {
  const auth = { preHandler: app.authenticate };
  app.get('/learning/library/:id/studio', auth, async (request) => {
    const { id } = params.parse(request.params),
      p = request.principal!;
    const model = await withTenant(p.tenantId, (db) =>
      db.learningSource.findFirst({
        where: { id, ownerId: p.userId, mime: 'model/gltf-binary', status: 'ready' },
        select: { id: true, title: true, storagePath: true, metadata: true },
      }),
    );
    if (!model) throw new NotFoundError('Private model');
    const meta = (model.metadata ?? {}) as Record<string, unknown>;
    const client = model.storagePath === 'mss:glb' ? modelClient(env) : null;
    if (z.object({ shared: z.string().optional() }).parse(request.query).shared === '1') {
      requirePrivateAuthor(p);
      if (!client) throw new NotFoundError('Shared annotations');
      return sharedDocument(client, sourceLink(model).modelId, id, model.title);
    }
    return {
      canShare: !!client,
      revision: Number(meta.studioRevision ?? 0),
      document: meta.annotationStudio ?? null,
    };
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
        const model = await db.learningSource.findFirst({
          where: { id, ownerId: p.userId, mime: 'model/gltf-binary', status: 'ready' },
        });
        if (!model) throw new NotFoundError('Private model');
        const metadata = (model.metadata ?? {}) as Record<string, unknown>,
          revision = Number(metadata.studioRevision ?? 0);
        // Older open tabs send an ordinary revision-zero PUT. Recognize only the
        // exact untouched import document, never a teacher's edited studio.
        const { scene, id: documentId, updatedAt } = input.document;
        const legacySeed = input.shared === false && input.revision === 0 &&
          scene.model_source === 'sketchfab' && scene.model_attribution &&
          scene.title === model.title.slice(0, 100) &&
          isDeepStrictEqual(input.document, annotationStudioDocumentSchema.safeParse(
            sketchfabStudioDocument(scene.title, scene.model_attribution, documentId, updatedAt),
          ).data);
        const initializing = input.initializeOnly || legacySeed;
        input.document.scene.model_url = '';
        if (input.shared) {
          const client = model.storagePath === 'mss:glb' ? modelClient(env) : null;
          if (!client) throw new NotFoundError('Shared annotations');
          const version = await saveShared(
            client,
            sourceLink(model).modelId,
            input.revision,
            input.document,
          );
          return { revision: version, document: input.document, shared: true };
        }
        // A library import only needs a studio to exist. Never replace saved work.
        if (initializing && metadata.annotationStudio)
          return { revision, document: metadata.annotationStudio };
        if (!initializing && revision !== input.revision)
          throw new ConflictError(
            'This studio was updated elsewhere. Reopen it before saving your changes.',
          );
        const saved = await db.learningSource.updateMany({
          where: {
            id,
            ownerId: p.userId,
            status: 'ready',
            metadata: { equals: model.metadata as Prisma.InputJsonValue },
          },
          data: {
            metadata: {
              ...metadata,
              annotationStudio: input.document,
              studioRevision: revision + 1,
            } as Prisma.InputJsonValue,
          },
        });
        if (!saved.count && initializing) {
          const latest = await db.learningSource.findFirst({
            where: { id, ownerId: p.userId, mime: 'model/gltf-binary', status: 'ready' },
            select: { metadata: true },
          });
          const meta = latest?.metadata as Record<string, unknown> | null | undefined;
          if (meta?.annotationStudio)
            return { revision: Number(meta.studioRevision ?? 0), document: meta.annotationStudio };
          throw new ConflictError('The model changed during import. Retry saving it.');
        }
        if (!saved.count) throw new ConflictError('Model changed. Reopen the studio.');
        return { revision: revision + 1, document: input.document };
      });
    },
  );
}
