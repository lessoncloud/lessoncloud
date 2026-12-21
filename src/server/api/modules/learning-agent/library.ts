import { annotationStudioRoutes } from './annotation-studio';
import type { AuthPrincipal } from '@/lib/types';
import { sendPrivateFile } from '../../lib/private-files';
import { assetStore, s3Configuration } from '@/lib/storage';
import { readLearningFile, writeLearningFile, deleteLearningFile } from '@/lib/db';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import {
  withTenant,
  learningStorageRoot,
  isLearningStoragePath,
  metadataFromGlbBuffer,
  type Prisma,
} from '@/lib/db';
import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { ValidationError, NotFoundError, ConflictError } from '../../lib/errors';
import { requirePrivateAuthor } from '../learning-hub/access';
const maxBytes = 50 * 1024 * 1024;
interface Node {
  name?: string;
  mesh?: number;
  children?: number[];
}
interface Glb {
  nodes?: Node[];
  meshes?: { name?: string; primitives?: unknown[] }[];
  scenes?: { nodes?: number[] }[];
  scene?: number;
  buffers?: { uri?: string }[];
  images?: { uri?: string }[];
}
export function inspectPrivateModel(bytes: Buffer) {
  if (
    bytes.length < 20 ||
    bytes.readUInt32LE(0) !== 0x46546c67 ||
    bytes.readUInt32LE(4) !== 2 ||
    bytes.readUInt32LE(8) !== bytes.length
  )
    throw new ValidationError('Upload a complete GLB 2.0 model.');
  const length = bytes.readUInt32LE(12);
  if (
    length > 8 * 1024 * 1024 ||
    length + 20 > bytes.length ||
    bytes.readUInt32LE(16) !== 0x4e4f534a
  )
    throw new ValidationError('The model JSON chunk is invalid or too large.');
  let gltf: Glb;
  try {
    gltf = JSON.parse(bytes.subarray(20, 20 + length).toString());
  } catch {
    throw new ValidationError('The model JSON could not be read.');
  }
  if (
    [...(gltf.buffers ?? []), ...(gltf.images ?? [])].some(
      (x) => x.uri && !x.uri.startsWith('data:'),
    )
  )
    throw new ValidationError(
      'Use a self-contained GLB. External files and remote texture URLs are not allowed in private models.',
    );
  const stats = metadataFromGlbBuffer(bytes);
  if (!stats?.vertices || !stats.polycount || stats.polycount > 2000000)
    throw new ValidationError('Use a model with valid geometry and at most two million triangles.');
  const parts: { key: string; name: string }[] = [],
    visited = new Set<number>();
  const visit = (index: number, depth = 0) => {
    if (depth > 100 || visited.has(index)) return;
    visited.add(index);
    const n = gltf.nodes?.[index];
    if (!n) return;
    if (n.mesh !== undefined) {
      const mesh = gltf.meshes?.[n.mesh];
      for (const [i] of (mesh?.primitives ?? []).entries())
        parts.push({
          key: `mesh-${parts.length}`,
          name:
            (n.name ?? mesh?.name ?? `Unidentified part ${parts.length + 1}`).slice(0, 100) +
            (i ? ` (${i + 1})` : ''),
        });
    }
    for (const child of n.children ?? []) visit(child, depth + 1);
  };
  for (const root of gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? (gltf.nodes ?? []).map((_, i) => i))
    visit(root);
  if (parts.length > 500)
    throw new ValidationError('Use a model with at most 500 component meshes.');
  return { stats, parts, labels: [], labelsReviewed: false };
}
async function assertLibraryQuota(p: AuthPrincipal, additionalBytes: number) {
  await withTenant(p.tenantId, async (db) => {
    const existing = await db.learningSource.findMany({
      where: { ownerId: p.userId, mime: 'model/gltf-binary' },
      select: { metadata: true },
    });
    const total = existing.reduce(
      (n, s) => n + Number((s.metadata as { size?: number } | null)?.size ?? 0),
      0,
    );
    if (existing.length >= 20 || total + additionalBytes > 200 * 1024 * 1024)
      throw new ConflictError('Your private library limit is 20 models and 200 MB.');
  });
}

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
    const source = await withTenant(p.tenantId, async (db) => {
      await db.$queryRaw`SELECT id FROM users WHERE id=${p.userId}::uuid FOR UPDATE`;
      const existing = await db.learningSource.findMany({
        where: { ownerId: p.userId, mime: 'model/gltf-binary' },
        select: { metadata: true },
      });
      const total = existing.reduce(
        (n, s) => n + Number((s.metadata as { size?: number } | null)?.size ?? 0),
        0,
      );
      if (existing.length >= 20 || total + bytes.length > 200 * 1024 * 1024)
        throw new ConflictError('Your private library limit is 20 models and 200 MB.');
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
  env: Pick<ApiEnv, 'STAGING_DIR'>,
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
    throw new ValidationError('Use a complete model no larger than 50 MB.');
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
  annotationStudioRoutes(app);
  const auth = { preHandler: app.authenticate };
  app.get('/learning/library', auth, async (request) => ({
    models: (
      await withTenant(request.principal!.tenantId, (db) =>
        db.learningSource.findMany({
          where: { ownerId: request.principal!.userId, mime: 'model/gltf-binary' },
          select: { id: true, title: true, status: true, metadata: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
      )
    ).map(({ metadata, ...model }) => {
      const { annotationStudio: _studio, ...lightweight } = (metadata ?? {}) as Record<
        string,
        unknown
      >;
      return { ...model, metadata: lightweight };
    }),
  }));
  app.post('/learning/library/upload-intent', auth, async (request) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const input = z
      .object({
        fileName: z.string().min(1).max(255),
        sizeBytes: z.number().int().positive().max(maxBytes),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .strict()
      .parse(request.body);
    if (!input.fileName.toLowerCase().endsWith('.glb'))
      throw new ValidationError('Choose a self-contained GLB model (maximum 50 MB).');
    await assertLibraryQuota(p, input.sizeBytes);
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
      throw new ValidationError('Choose a self-contained GLB model (maximum 50 MB).');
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
      throw new ValidationError('Choose a self-contained GLB model (maximum 50 MB).');
    const bytes = await file.toBuffer();
    if (file.file.truncated) throw new ValidationError('Model exceeds 50 MB.');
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
      db.learningSource.findFirst({ where: { id, ownerId: p.userId, mime: 'model/gltf-binary' } }),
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
          where: { id, ownerId: p.userId, mime: 'model/gltf-binary' },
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
          await db.$queryRaw`SELECT id FROM learning_sources WHERE id=${id}::uuid FOR UPDATE`;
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
              metadata: { modelId: id },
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
      db.learningSource.findFirst({ where: { id, ownerId: p.userId, mime: 'model/gltf-binary' } }),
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
        where: { id, ownerId: request.principal!.userId, mime: 'model/gltf-binary' },
      }),
    );
    if (!model) throw new NotFoundError('Private model');
    return reply.code(410).send({
      code: 'ANNOTATION_EDITOR_RETIRED',
      message: 'The previous annotation editor has been removed. Saved annotations are preserved.',
    });
  });
}

/** "layers_of-the-earth (2).glb" → "Layers of the earth (2)": a readable name for an uploaded model. */
export function modelTitle(filename: string): string {
  const base = filename
    .replace(/\.glb$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const named = base || '3D model';
  return (named.charAt(0).toUpperCase() + named.slice(1)).slice(0, 200);
}
