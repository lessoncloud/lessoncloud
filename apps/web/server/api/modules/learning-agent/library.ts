import { maxBytes, modelTitle, inspectPrivateModel } from './model-inspection';
export { modelTitle, inspectPrivateModel } from './model-inspection';
import { mssRoutes, modelClient, redirectModel, importModel, startUpload } from './model-storage';
import { annotationStudioRoutes } from './annotation-studio';
import { modelShareRoutes } from './model-shares';
import { isScene, sceneRoutes, sendScene } from './scenes';
import { studioAiRoutes } from './studio-ai';
import { sceneAuthorRoutes } from './scene-author';
import type { AuthPrincipal } from '@lessoncloud/types';
import { sendPrivateFile } from '../../lib/private-files';
import { assetStore, s3Configuration } from '@lessoncloud/storage';
import { readLearningFile, writeLearningFile, deleteLearningFile } from '@lessoncloud/db';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import {
  withTenant,
  learningStorageRoot,
  isLearningStoragePath,
  type Prisma,
} from '@lessoncloud/db';
import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { readSketchfabProof } from '../../lib/sketchfab-proof';
import { findSketchfabDownload } from '../../lib/sketchfab-downloads';
import { ValidationError, NotFoundError, ConflictError } from '../../lib/errors';
import { requirePrivateAuthor } from '../learning-hub/access';
async function persistPrivateLibraryModel(
  p: AuthPrincipal,
  env: Pick<ApiEnv, 'STAGING_DIR'>,
  id: string,
  bytes: Buffer,
  filename: string,
  storagePath: string,
  provenance?: {
    provider: string;
    uid: string;
    url: string;
    author: string;
    license: string;
    aiUseAllowed?: boolean;
    thumbnail?: string | null;
  },
): Promise<{ id: string; title: string; metadata: Prisma.JsonValue | null; status: string }> {
  let metadata: ReturnType<typeof inspectPrivateModel>;
  try {
    metadata = inspectPrivateModel(bytes);
  } catch (e) {
    await deleteLearningFile(storagePath, env.STAGING_DIR).catch(() => undefined);
    if (e instanceof ValidationError) throw e;
    throw new ValidationError(
      'This GLB has invalid geometry metadata. Export a self-contained GLB and try again.',
    );
  }
  try {
    // No model-count or total-size limit on the private library.
    const source = await withTenant(p.tenantId, async (db) => {
      return db.learningSource.create({
        data: {
          id,
          tenantId: p.tenantId,
          ownerId: p.userId,
          title: modelTitle(filename),
          mime: 'model/gltf-binary',
          status: 'ready',
          storagePath,
          passages: [],
          metadata: {
            ...metadata,
            size: bytes.length,
            revision: 0,
            ...(provenance ? { provenance } : {}),
          } as unknown as Prisma.InputJsonValue,
        },
      });
    });
    return { id: source.id, title: source.title, metadata: source.metadata, status: source.status };
  } catch (e) {
    await deleteLearningFile(storagePath, env.STAGING_DIR).catch(() => undefined);
    throw e;
  }
}

export async function savePrivateLibraryModel(
  p: AuthPrincipal,
  env: ApiEnv,
  bytes: Buffer,
  filename: string,
  provenance?: {
    provider: string;
    uid: string;
    url: string;
    author: string;
    license: string;
    aiUseAllowed?: boolean;
    thumbnail?: string | null;
  },
): Promise<{ id: string; title: string; metadata: Prisma.JsonValue | null; status: string }> {
  requirePrivateAuthor(p);
  if (!bytes.length || bytes.length > maxBytes)
    throw new ValidationError('Use a complete model no larger than 200 MB.');
  const client = modelClient(env);
  if (client) return importModel(p, client, filename, async () => bytes, provenance);
  const id = randomUUID(),
    directory = join(learningStorageRoot(env.STAGING_DIR), p.tenantId, 'models');
  const path = await writeLearningFile(
    join(directory, id),
    bytes,
    env.STAGING_DIR,
    'model/gltf-binary',
  );
  return persistPrivateLibraryModel(p, env, id, bytes, filename, path, provenance);
}
export async function privateLibraryRoutes(app: ApiApp, { env }: { env: ApiEnv }) {
  annotationStudioRoutes(app, env);
  modelShareRoutes(app, env);
  studioAiRoutes(app, env);
  sceneAuthorRoutes(app, env);
  mssRoutes(app, env);
  sceneRoutes(app);
  const auth = { preHandler: app.authenticate };
  /** The teacher's library copy of a Sketchfab model, so lessons show it in LessonCloud's viewer. */
  app.get('/learning/library/sketchfab/:uid', auth, async (request) => {
    const uid = z
      .string()
      .regex(/^[a-f0-9]{32}$/i)
      .parse((request.params as { uid: string }).uid)
      .toLowerCase();
    const own = await withTenant(request.principal!.tenantId, (db) =>
      db.learningSource.findMany({
        where: { ownerId: request.principal!.userId, mime: 'model/gltf-binary', status: 'ready' },
        select: { id: true, title: true, metadata: true },
        orderBy: { createdAt: 'desc' },
      }),
    );
    const found = own.find(
      (m) =>
        String((m.metadata as { provenance?: { uid?: unknown } } | null)?.provenance?.uid ?? '').toLowerCase() === uid,
    );
    return { model: found ? { id: found.id, title: found.title } : null };
  });
  app.get('/learning/library', auth, async (request) => ({
    models: (
      await withTenant(request.principal!.tenantId, (db) =>
        db.learningSource.findMany({
          where: { ownerId: request.principal!.userId, mime: 'model/gltf-binary', status: 'ready' },
          select: { id: true, title: true, status: true, metadata: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
      )
    ).map(({ metadata, ...model }) => {
      const { annotationStudio, scene: _scene, ...lightweight } = (metadata ?? {}) as Record<
        string,
        unknown
      >;
      // So pages don't ask for a picture that was never saved.
      const hasPicture = !!(
        (annotationStudio as { thumbnail?: string } | null | undefined)?.thumbnail ||
        lightweight.thumbnailLink ||
        lightweight.viewsSourceId ||
        lightweight.thumbnail
      );
      return { ...model, hasPicture, metadata: lightweight };
    }),
  }));
  app.post('/learning/library/upload-intent', auth, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const p = request.principal!;
    requirePrivateAuthor(p);
    const input = z
      .object({
        fileName: z.string().min(1).max(255),
        sizeBytes: z.number().int().positive().max(maxBytes),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        sketchfabProof: z.string().max(8000).optional(),
      })
      .strict()
      .parse(request.body);
    if (!input.fileName.toLowerCase().endsWith('.glb'))
      throw new ValidationError('Choose a self-contained GLB model (maximum 200 MB).');
    // A file the server downloaded from Sketchfab for this user keeps its Sketchfab identity.
    const proof =
      (input.sketchfabProof
        ? readSketchfabProof(
            env.JWT_REFRESH_SECRET,
            input.sketchfabProof,
            `${p.tenantId}:${p.userId}`,
            input.sha256,
          )
        : null) ??
      // No proof from the browser: match the file to a Sketchfab download recorded for this user.
      (await findSketchfabDownload(p, input.sha256).catch(() => null));
    const client = modelClient(env);
    if (client)
      return startUpload(
        p,
        client,
        input,
        proof
          ? {
              provider: 'sketchfab',
              uid: proof.uid,
              url: proof.url,
              author: proof.author,
              license: proof.license,
              thumbnail: proof.thumbnail,
              aiUseAllowed: proof.aiUseAllowed,
              name: proof.name,
            }
          : undefined,
      );
    if (!s3Configuration(process.env)) return { directUpload: false };
    const sourceId = randomUUID();
    const key = `learning/${p.tenantId}/models/${sourceId}`;
    const signed = await assetStore().presignLearningPut(
      key,
      input.sizeBytes,
      input.sha256,
      'model/gltf-binary',
    );
    return {
      directUpload: true,
      sourceId,
      uploadUrl: signed.url,
      headers: signed.headers,
      expiresIn: 600,
    };
  });
  app.post('/learning/library/complete-upload', auth, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const input = z
      .object({
        sourceId: z.string().uuid(),
        fileName: z.string().min(1).max(255),
        sizeBytes: z.number().int().positive().max(maxBytes),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .strict()
      .parse(request.body);
    if (!input.fileName.toLowerCase().endsWith('.glb'))
      throw new ValidationError('Choose a self-contained GLB model (maximum 200 MB).');
    if (modelClient(env)) throw new ConflictError('Start a new model upload.');
    const config = s3Configuration(process.env);
    if (!config) throw new ValidationError('Direct storage upload is not configured.');
    const key = `learning/${p.tenantId}/models/${input.sourceId}`;
    const stored = await assetStore().head(key);
    if (stored.sizeBytes !== input.sizeBytes || stored.sha256 !== input.sha256)
      throw new ValidationError('Uploaded model verification failed. Upload the file again.');
    const storagePath = `s3://${config.bucket}/${key}`;
    const bytes = await readLearningFile(storagePath, env.STAGING_DIR, maxBytes);
    const model = await persistPrivateLibraryModel(
      p,
      env,
      input.sourceId,
      bytes,
      input.fileName,
      storagePath,
    );
    return reply.code(201).send({ model });
  });
  app.post('/learning/library/upload', auth, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const file = await request.file({ limits: { fileSize: maxBytes, files: 1 } });
    if (!file || !file.filename.toLowerCase().endsWith('.glb'))
      throw new ValidationError('Choose a self-contained GLB model (maximum 200 MB).');
    const bytes = await file.toBuffer();
    if (file.file.truncated) throw new ValidationError('Model exceeds 200 MB.');
    const model = await savePrivateLibraryModel(p, env, bytes, file.filename);
    return reply.code(201).send({ model });
  });
  app.get('/learning/library/:id/file', auth, async (request, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params),
      p = request.principal!;
    const source = await withTenant(p.tenantId, (db) =>
      db.learningSource.findFirst({
        where: { id, ownerId: p.userId, mime: 'model/gltf-binary', status: 'ready' },
      }),
    );
    if (source && isScene(source)) return sendScene(env, request, reply, source);
    if (source?.storagePath === 'mss:glb') return redirectModel(env, source, reply, request.method);
    if (!source?.storagePath || !isLearningStoragePath(source.storagePath, env.STAGING_DIR))
      throw new NotFoundError('Private model');
    return sendPrivateFile(
      request,
      reply,
      source.storagePath,
      'model/gltf-binary',
      env.STAGING_DIR,
      { revalidate: true },
    );
  });
  app.get('/learning/library/:id/thumbnail', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const model = await withTenant(p.tenantId, (db) =>
      db.learningSource.findFirst({
        where: { id, ownerId: p.userId, mime: 'model/gltf-binary', status: 'ready' },
      }),
    );
    if (!model) throw new NotFoundError('Private model');
    const studioThumbnail = (model.metadata as { annotationStudio?: { thumbnail?: string } } | null)
      ?.annotationStudio?.thumbnail;
    if (
      studioThumbnail &&
      studioThumbnail.length <= 800000 &&
      /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(studioThumbnail)
    )
      return reply
        .header('Cache-Control', 'private, no-store')
        .header('X-Content-Type-Options', 'nosniff')
        .type('image/jpeg')
        .send(Buffer.from(studioThumbnail.split(',')[1]!, 'base64'));
    const sceneThumbnail = (model.metadata as { thumbnail?: string } | null)?.thumbnail;
    if (isScene(model)) {
      if (!sceneThumbnail?.startsWith('data:image/jpeg;base64,')) throw new NotFoundError('Scene thumbnail');
      return reply
        .header('Cache-Control', 'private, no-store')
        .header('X-Content-Type-Options', 'nosniff')
        .type('image/jpeg')
        .send(Buffer.from(sceneThumbnail.split(',')[1]!, 'base64'));
    }
    if (
      model.storagePath === 'mss:glb' &&
      (model.metadata as { thumbnailLink?: unknown })?.thumbnailLink
    )
      return redirectModel(env, model, reply, request.method, 'thumbnail');
    const viewId = (model?.metadata as { viewsSourceId?: string } | null)?.viewsSourceId;
    const views = viewId
      ? await withTenant(p.tenantId, (db) =>
          db.learningSource.findFirst({
            where: { id: viewId, ownerId: p.userId, mime: 'application/x-void-model-views' },
          }),
        )
      : null;
    if (!views?.storagePath || !isLearningStoragePath(views.storagePath, env.STAGING_DIR))
      throw new NotFoundError('Model thumbnail');
    const data = await readLearningFile(views.storagePath, env.STAGING_DIR);
    if (data.length > 5 * 1024 * 1024) throw new NotFoundError('Model thumbnail');
    const image = (JSON.parse(data.toString()) as { views?: { image: string }[] }).views?.[0]
      ?.image;
    if (!image?.startsWith('data:image/jpeg;base64,/9j/'))
      throw new NotFoundError('Model thumbnail');
    return reply
      .header('Cache-Control', 'private, no-store')
      .header('X-Content-Type-Options', 'nosniff')
      .type('image/jpeg')
      .send(Buffer.from(image.split(',')[1]!, 'base64'));
  });
  app.post(
    '/learning/library/:id/views',
    { ...auth, bodyLimit: 5 * 1024 * 1024 },
    async (request, reply) => {
      const p = request.principal!;
      requirePrivateAuthor(p);
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const position = z.tuple([
        z.number().min(-1).max(1),
        z.number().min(-1).max(1),
        z.number().min(-1).max(1),
      ]);
      const input = z
        .object({
          views: z
            .array(
              z
                .object({
                  name: z.string().min(1).max(40),
                  image: z
                    .string()
                    .max(600000)
                    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/),
                  anchors: z
                    .array(
                      z
                        .object({
                          x: z.number().min(0).max(1),
                          y: z.number().min(0).max(1),
                          meshKey: z.string().regex(/^mesh-\d+$/),
                          position,
                        })
                        .strict(),
                    )
                    .max(64),
                })
                .strict(),
            )
            .min(1)
            .max(6),
        })
        .strict()
        .parse(request.body);
      const source = await withTenant(p.tenantId, (db) =>
        db.learningSource.findFirst({
          where: { id, ownerId: p.userId, mime: 'model/gltf-binary', status: 'ready' },
        }),
      );
      if (!source) throw new NotFoundError('Private model');
      const metadata = source.metadata as { parts: { key: string }[] };
      if (
        input.views.some((v) =>
          v.anchors.some((a) => !metadata.parts.some((p) => p.key === a.meshKey)),
        )
      )
        throw new ValidationError('View anchors must reference actual model components.');
      const viewId = randomUUID(),
        directory = join(learningStorageRoot(env.STAGING_DIR), p.tenantId),
        path = join(directory, viewId);
      const storedPath = await writeLearningFile(
        path,
        JSON.stringify(input),
        env.STAGING_DIR,
        'application/json',
      );
      try {
        await withTenant(p.tenantId, async (db) => {
          const current = await db.learningSource.findFirstOrThrow({
            where: { id, ownerId: p.userId },
          });
          await db.learningSource.create({
            data: {
              id: viewId,
              tenantId: p.tenantId,
              ownerId: p.userId,
              title: 'Model views',
              mime: 'application/x-void-model-views',
              storagePath: storedPath,
              passages: [],
              metadata: { modelId: id, size: Buffer.byteLength(JSON.stringify(input)) },
            },
          });
          await db.learningSource.update({
            where: { id },
            data: { metadata: { ...(current.metadata as object), viewsSourceId: viewId } },
          });
        });
      } catch (error) {
        await deleteLearningFile(storedPath, env.STAGING_DIR);
        throw error;
      }
      return reply.code(201).send({ saved: true });
    },
  );
  app.get('/learning/library/:id/annotations/history', auth, async (request) => {
    const p = request.principal!,
      { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const source = await withTenant(p.tenantId, (db) =>
      db.learningSource.findFirst({
        where: { id, ownerId: p.userId, mime: 'model/gltf-binary', status: 'ready' },
      }),
    );
    if (!source) throw new NotFoundError('Private model');
    return {
      revisions: await withTenant(p.tenantId, (db) =>
        db.learningAnnotationRevision.findMany({
          where: { modelId: id, ownerId: p.userId },
          orderBy: { revision: 'desc' },
          take: 50,
        }),
      ),
    };
  });
  app.patch('/learning/library/:id/labels', auth, async (request, reply) => {
    requirePrivateAuthor(request.principal!);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const model = await withTenant(request.principal!.tenantId, (db) =>
      db.learningSource.findFirst({
        where: {
          id,
          ownerId: request.principal!.userId,
          mime: 'model/gltf-binary',
          status: 'ready',
        },
      }),
    );
    if (!model) throw new NotFoundError('Private model');
    return reply.code(410).send({
      code: 'ANNOTATION_EDITOR_RETIRED',
      message: 'The previous annotation editor has been removed. Saved annotations are preserved.',
    });
  });
}
