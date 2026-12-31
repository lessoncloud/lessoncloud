import { randomUUID, timingSafeEqual } from 'node:crypto';
import { withTenant, isLearningStoragePath, type Prisma } from '@lessoncloud/db';
import { sharingBlocked } from '@lessoncloud/db/content-reports';
import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { sendPrivateFile } from '../../lib/private-files';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../lib/errors';
import { shareCode, shareSecret } from '../../lib/share-code';
import { assertFeatureOn } from '../../lib/switches';
import { requirePrivateAuthor } from '../learning-hub/access';
import { redirectModel } from './model-storage';
import { isScene, sendScene } from './scenes';

/**
 * Read-only links to an annotated model in a teacher's library.
 *
 * A link is `<tenant>.<model>.<secret>`. The secret is derived from a random nonce kept in the
 * model's metadata (`shareNonce`), so the owner can show the same link again, and removing the
 * nonce turns every copy of the link off. No table is needed.
 *
 * A simulation can also be listed publicly (`listed`: when). It then shows in the galleries, opening
 * through its link, so turning the link off takes it out of them too.
 */
const params = z.object({ id: z.string().uuid() });
const codeParams = z.object({ code: z.string().max(200) });
const uuid = z.string().uuid();
const mime = 'model/gltf-binary';

function nonceOf(metadata: unknown) {
  const nonce = (metadata as { shareNonce?: unknown } | null)?.shareNonce;
  return typeof nonce === 'string' && nonce ? nonce : null;
}

const isListed = (metadata: unknown) => !!(metadata as { listed?: unknown } | null)?.listed;

/** Finds the model a link points at, or throws NotFound for a wrong, old or stopped link. */
export async function sharedModel(env: ApiEnv, code: string) {
  const [tenantId, modelId, secret] = code.split('.');
  if (!uuid.safeParse(tenantId).success || !uuid.safeParse(modelId).success || !secret)
    throw new NotFoundError('Shared model');
  const model = await withTenant(tenantId!, (db) =>
    db.learningSource.findFirst({ where: { id: modelId!, mime, status: 'ready' } }),
  );
  const nonce = nonceOf(model?.metadata);
  if (!model || !nonce) throw new NotFoundError('Shared model');
  const expected = Buffer.from(shareSecret(env.JWT_REFRESH_SECRET, model.id, nonce));
  const given = Buffer.from(secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    throw new NotFoundError('Shared model');
  return model;
}

/** Refuses a public link or listing after the LessonCloud team took the item down, until they allow it. */
async function assertSharingAllowed(id: string) {
  assertFeatureOn('sharing');
  if (await sharingBlocked(id))
    throw new ForbiddenError(
      'The LessonCloud team took this down, so it can’t be shared publicly. You can still use it privately. To ask for a review, write to support@lessoncloud.app.',
      'SHARING_TAKEN_DOWN',
    );
}

export function modelShareRoutes(app: ApiApp, env: ApiEnv) {
  const auth = { preHandler: app.authenticate };
  const owned = (tenantId: string, userId: string, id: string) =>
    withTenant(tenantId, (db) =>
      db.learningSource.findFirst({ where: { id, ownerId: userId, mime, status: 'ready' } }),
    );
  const linkFor = (tenantId: string, id: string, nonce: string | null) =>
    nonce ? shareCode(env.JWT_REFRESH_SECRET, tenantId, id, nonce) : null;
  /** Sets or clears the share nonce and public listing, failing if the model changed in between. */
  async function setSharing(
    tenantId: string,
    userId: string,
    id: string,
    nonce: string | null,
    listed: string | null = null,
  ) {
    return withTenant(tenantId, async (db) => {
      const model = await db.learningSource.findFirst({
        where: { id, ownerId: userId, mime, status: 'ready' },
      });
      if (!model) throw new NotFoundError('Private model');
      const { shareNonce: _old, listed: _listed, ...rest } = (model.metadata ?? {}) as Record<string, unknown>;
      const saved = await db.learningSource.updateMany({
        // The tenant must be named: the gateway refuses scene writes without it.
        where: { id, tenantId, ownerId: userId, metadata: { equals: model.metadata as Prisma.InputJsonValue } },
        data: {
          metadata: {
            ...rest,
            ...(nonce ? { shareNonce: nonce } : {}),
            ...(nonce && listed ? { listed } : {}),
          } as Prisma.InputJsonValue,
        },
      });
      if (!saved.count) throw new ConflictError('The model changed. Try again.');
    });
  }

  app.get('/learning/library/:id/share', auth, async (request) => {
    const { id } = params.parse(request.params),
      p = request.principal!;
    const model = await owned(p.tenantId, p.userId, id);
    if (!model) throw new NotFoundError('Private model');
    return { code: linkFor(p.tenantId, id, nonceOf(model.metadata)), listed: isListed(model.metadata) };
  });
  app.post('/learning/library/:id/share', auth, async (request) => {
    const { id } = params.parse(request.params),
      p = request.principal!;
    requirePrivateAuthor(p);
    const model = await owned(p.tenantId, p.userId, id);
    if (!model) throw new NotFoundError('Private model');
    let nonce = nonceOf(model.metadata);
    if (!nonce) {
      await assertSharingAllowed(id);
      nonce = randomUUID();
      await setSharing(p.tenantId, p.userId, id, nonce);
    }
    return { code: linkFor(p.tenantId, id, nonce) };
  });
  app.delete('/learning/library/:id/share', auth, async (request) => {
    const { id } = params.parse(request.params),
      p = request.principal!;
    requirePrivateAuthor(p);
    await setSharing(p.tenantId, p.userId, id, null);
    return { code: null };
  });
  /** Lists a simulation in the public galleries, or takes it out. Its link stays on either way. */
  app.put('/learning/library/:id/listing', auth, async (request) => {
    const { id } = params.parse(request.params),
      { listed } = z.object({ listed: z.boolean() }).strict().parse(request.body),
      p = request.principal!;
    requirePrivateAuthor(p);
    const model = await owned(p.tenantId, p.userId, id);
    if (!model) throw new NotFoundError('Own simulation');
    if (listed && !isScene(model)) throw new ValidationError('Only a simulation can be listed publicly.');
    if (listed) await assertSharingAllowed(id);
    const nonce = nonceOf(model.metadata) ?? (listed ? randomUUID() : null);
    if (listed !== isListed(model.metadata))
      await setSharing(p.tenantId, p.userId, id, nonce, listed ? new Date().toISOString() : null);
    return { code: linkFor(p.tenantId, id, nonce), listed };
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
