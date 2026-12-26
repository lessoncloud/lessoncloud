import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { withTenant, isLearningStoragePath, type Prisma } from '@lessoncloud/db';
import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { sendPrivateFile } from '../../lib/private-files';
import { ConflictError, NotFoundError } from '../../lib/errors';
import { requirePrivateAuthor } from '../learning-hub/access';
import { redirectModel } from './model-storage';
import { isScene, sendScene } from './scenes';

/**
 * Read-only links to an annotated model in a teacher's library.
 *
 * A link is `<tenant>.<model>.<secret>`. The secret is derived from a random nonce kept in the
 * model's metadata (`shareNonce`), so the owner can show the same link again, and removing the
 * nonce turns every copy of the link off. No table is needed.
 */
const params = z.object({ id: z.string().uuid() });
const codeParams = z.object({ code: z.string().max(200) });
const uuid = z.string().uuid();
const mime = 'model/gltf-binary';

const secretFor = (key: string, modelId: string, nonce: string) =>
  createHmac('sha256', key).update(`model-share:${modelId}:${nonce}`).digest('hex').slice(0, 40);

function nonceOf(metadata: unknown) {
  const nonce = (metadata as { shareNonce?: unknown } | null)?.shareNonce;
  return typeof nonce === 'string' && nonce ? nonce : null;
}

/** Finds the model a link points at, or throws NotFound for a wrong, old or stopped link. */
async function sharedModel(env: ApiEnv, code: string) {
  const [tenantId, modelId, secret] = code.split('.');
  if (!uuid.safeParse(tenantId).success || !uuid.safeParse(modelId).success || !secret)
    throw new NotFoundError('Shared model');
  const model = await withTenant(tenantId!, (db) =>
    db.learningSource.findFirst({ where: { id: modelId!, mime, status: 'ready' } }),
  );
  const nonce = nonceOf(model?.metadata);
  if (!model || !nonce) throw new NotFoundError('Shared model');
  const expected = Buffer.from(secretFor(env.JWT_REFRESH_SECRET, model.id, nonce));
  const given = Buffer.from(secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    throw new NotFoundError('Shared model');
  return model;
}

export function modelShareRoutes(app: ApiApp, env: ApiEnv) {
  const auth = { preHandler: app.authenticate };
  const owned = (tenantId: string, userId: string, id: string) =>
    withTenant(tenantId, (db) =>
      db.learningSource.findFirst({ where: { id, ownerId: userId, mime, status: 'ready' } }),
    );
  const linkFor = (tenantId: string, id: string, nonce: string | null) =>
    nonce ? `${tenantId}.${id}.${secretFor(env.JWT_REFRESH_SECRET, id, nonce)}` : null;
  /** Sets or clears the share nonce, failing if the model changed in between. */
  async function setNonce(tenantId: string, userId: string, id: string, nonce: string | null) {
    return withTenant(tenantId, async (db) => {
      const model = await db.learningSource.findFirst({
        where: { id, ownerId: userId, mime, status: 'ready' },
      });
      if (!model) throw new NotFoundError('Private model');
      const { shareNonce: _old, ...rest } = (model.metadata ?? {}) as Record<string, unknown>;
      const saved = await db.learningSource.updateMany({
        where: { id, ownerId: userId, metadata: { equals: model.metadata as Prisma.InputJsonValue } },
        data: { metadata: (nonce ? { ...rest, shareNonce: nonce } : rest) as Prisma.InputJsonValue },
      });
      if (!saved.count) throw new ConflictError('The model changed. Try again.');
    });
  }

  app.get('/learning/library/:id/share', auth, async (request) => {
    const { id } = params.parse(request.params),
      p = request.principal!;
    const model = await owned(p.tenantId, p.userId, id);
    if (!model) throw new NotFoundError('Private model');
    return { code: linkFor(p.tenantId, id, nonceOf(model.metadata)) };
  });
  app.post('/learning/library/:id/share', auth, async (request) => {
    const { id } = params.parse(request.params),
      p = request.principal!;
    requirePrivateAuthor(p);
    const model = await owned(p.tenantId, p.userId, id);
    if (!model) throw new NotFoundError('Private model');
    let nonce = nonceOf(model.metadata);
    if (!nonce) {
      nonce = randomUUID();
      await setNonce(p.tenantId, p.userId, id, nonce);
    }
    return { code: linkFor(p.tenantId, id, nonce) };
  });
  app.delete('/learning/library/:id/share', auth, async (request) => {
    const { id } = params.parse(request.params),
      p = request.principal!;
    requirePrivateAuthor(p);
    await setNonce(p.tenantId, p.userId, id, null);
    return { code: null };
  });

  /** Public: the model's title and saved markers, for the read-only viewer. */
  app.get('/learning/shared-models/:code', async (request, reply) => {
    const { code } = codeParams.parse(request.params);
    const model = await sharedModel(env, code);
    const meta = (model.metadata ?? {}) as Record<string, unknown>;
    const studio = meta.annotationStudio as
      | { scene?: Record<string, unknown>; [key: string]: unknown }
      | undefined;
    reply.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer');
    return {
      title: model.title,
      document: studio ? { ...studio, scene: { ...studio.scene, model_url: '' } } : null,
    };
  });
  /** Public: the model file behind a link. */
  app.get('/learning/shared-models/:code/file', async (request, reply) => {
    const { code } = codeParams.parse(request.params);
    const model = await sharedModel(env, code);
    if (isScene(model)) return sendScene(env, request, reply, model);
    if (model.storagePath === 'mss:glb') return redirectModel(env, model, reply, request.method);
    if (!model.storagePath || !isLearningStoragePath(model.storagePath, env.STAGING_DIR))
      throw new NotFoundError('Shared model');
    return sendPrivateFile(request, reply, model.storagePath, mime, env.STAGING_DIR);
  });
}
