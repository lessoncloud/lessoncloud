import { withTenant, type Prisma } from '@lessoncloud/db';
import { z } from 'zod';
import { simLayer } from '@lessoncloud/types/scene';
import type { ApiApp, ApiReply, ApiRequest } from '../../lib/router';
import type { ApiEnv } from '../../env';
import { NotFoundError, ValidationError } from '../../lib/errors';
import { requirePrivateAuthor } from '../learning-hub/access';
import { redirectModel } from './model-storage';
import { sceneThumbnailPrompt, thumbnailInBackground } from '../../lib/thumbnails';

/**
 * A scene from the Scene Builder is stored as a description, not as a packed model file: the
 * library models it uses (by ID), each one's transform, the camera, lights and the camera tour.
 * Each model is stored once in MSS and the scene loads it from there when it opens.
 */
export const SCENE_STORAGE = 'scene:json';
export const SCENE_CONTENT_TYPE = 'application/vnd.lessoncloud.scene+json';
const mime = 'model/gltf-binary';
const maxSceneBytes = 512 * 1024;

type Row = {
  id: string;
  tenantId: string;
  ownerId: string;
  title: string;
  storagePath: string | null;
  metadata: Prisma.JsonValue | null;
};
type SceneMeta = { kind: 'scene'; scene: { project: unknown; view: unknown }; models: string[] };

export function isScene(source: { storagePath?: string | null } | null | undefined) {
  return source?.storagePath === SCENE_STORAGE;
}
function meta(source: Row) {
  return (source.metadata ?? {}) as Partial<SceneMeta>;
}

// Load project and dependencies in one snapshot. Older rows without a
// normalized scene still open from the original source metadata.
async function readScene(source: Row): Promise<Partial<SceneMeta>> {
  const [row] = await withTenant(source.tenantId, db => db.$queryRaw<{
    project: string; camera: string | null; models: string | null;
  }[]>`
    SELECT CAST(s.project AS CHAR) AS project, CAST(s.view_settings AS CHAR) AS camera,
      (SELECT CAST(JSON_ARRAYAGG(m.model_source_id) AS CHAR) FROM scene_models m
       WHERE m.scene_id=s.source_id) AS models
    FROM scenes s JOIN learning_sources p ON p.id=s.source_id
    WHERE p.id=${source.id} AND p.owner_id=${source.ownerId} AND p.tenant_id=${source.tenantId}
      AND p.storage_path='scene:json' AND p.status='ready'`);
  if (!row) return meta(source);
  const ids = new Set<string>(JSON.parse(row.models ?? '[]'));
  const ordered = (meta(source).models ?? []).filter(id => ids.delete(id));
  return {
    scene: { project: JSON.parse(row.project), view: row.camera ? JSON.parse(row.camera) : undefined },
    models: [...ordered, ...ids],
  };
}

const vec = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
const view = z
  .object({
    position: vec,
    target: vec,
    ortho: z.boolean(),
    zoom: z.number().finite(),
    fov: z.number().finite(),
  })
  .passthrough();
const project = z
  .object({
    title: z.string().max(200),
    parts: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            shape: z.enum(['Sphere', 'Box', 'Cylinder', 'Cone', 'Ring', 'Model']),
            position: vec,
            rotation: vec,
            scale: vec,
            visible: z.boolean(),
            source: z.string().uuid().optional(),
          })
          .passthrough(),
      )
      .max(64),
    shots: z.array(z.unknown()).max(100),
    /** Simulation layer (shapes, components, behaviours, controls); checked so a broken one never saves. */
    sim: simLayer.optional(),
  })
  .passthrough();
const body = z
  .object({
    title: z.string().trim().min(1).max(200),
    project,
    view,
    thumbnail: z
      .string()
      .max(800000)
      .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/)
      .optional(),
  })
  .strict();

/** The library models a scene uses. Every one must be the author's own ready MSS model. */
async function checkedModels(tenantId: string, ownerId: string, input: z.infer<typeof body>) {
  if (JSON.stringify(input.project).length + JSON.stringify(input.view).length > maxSceneBytes)
    throw new ValidationError('This scene description is too large.');
  const ids = [
    ...new Set(input.project.parts.flatMap((p) => (p.shape === 'Model' && p.source ? [p.source] : []))),
  ];
  if (input.project.parts.some((p) => p.shape === 'Model' && p.visible && !p.source))
    throw new ValidationError('Every model in the scene must be saved to your library first.');
  if (!ids.length) return ids;
  const found = await withTenant(tenantId, (db) =>
    db.learningSource.findMany({
      where: { id: { in: ids }, ownerId, mime, status: 'ready', storagePath: 'mss:glb' },
      select: { id: true },
    }),
  );
  if (found.length !== ids.length)
    throw new ValidationError('A model in this scene is no longer in your library.');
  return ids;
}

/**
 * Answers a model request for a scene row. With `?part=<id>` it sends that library model (only one
 * the scene lists, owned by the scene's author); otherwise it sends the scene description.
 */
export async function sendScene(env: ApiEnv, request: ApiRequest, reply: ApiReply, source: Row) {
  const { part } = z.object({ part: z.string().uuid().optional() }).passthrough().parse(request.query ?? {});
  const m = await readScene(source);
  if (part) {
    if (!m.models?.includes(part)) throw new NotFoundError('Scene model');
    const model = await withTenant(source.tenantId, (db) =>
      db.learningSource.findFirst({
        where: { id: part, ownerId: source.ownerId, mime, status: 'ready', storagePath: 'mss:glb' },
      }),
    );
    if (!model) throw new NotFoundError('Scene model');
    return redirectModel(env, model, reply, request.method);
  }
  return reply
    .header('Cache-Control', 'private, no-store')
    .header('X-Content-Type-Options', 'nosniff')
    .type(SCENE_CONTENT_TYPE)
    .send(
      JSON.stringify({
        kind: 'lessoncloud-scene',
        version: 1,
        title: source.title,
        project: m.scene?.project,
        view: m.scene?.view,
        models: m.models ?? [],
      }),
    );
}

/** A simulation gets its AI cover picture the first time it is saved as one (a no-op after). */
function coverSimulation(
  p: { tenantId: string; userId: string },
  id: string,
  input: z.infer<typeof body>,
) {
  if (!input.project.sim?.entities.length) return;
  thumbnailInBackground({
    who: p,
    type: 'scene',
    targetId: id,
    ownerId: p.userId,
    prompt: sceneThumbnailPrompt(input.title, input.project),
    charge: true,
  });
}

export function sceneRoutes(app: ApiApp) {
  const auth = { preHandler: app.authenticate };
  const params = z.object({ id: z.string().uuid() });
  function metadata(input: z.infer<typeof body>, models: string[]) {
    return {
      kind: 'scene',
      size: 0,
      scene: { project: input.project, view: input.view },
      models,
      ...(input.project.sim?.entities.length ? { simulation: true } : {}),
      ...(input.thumbnail ? { thumbnail: input.thumbnail } : {}),
    } as Prisma.InputJsonValue;
  }
  app.post('/learning/library/scenes', auth, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const input = body.parse(request.body);
    const models = await checkedModels(p.tenantId, p.userId, input);
    const row = await withTenant(p.tenantId, (db) =>
      db.learningSource.create({
        data: {
          tenantId: p.tenantId,
          ownerId: p.userId,
          mime,
          title: input.title,
          status: 'ready',
          storagePath: SCENE_STORAGE,
          metadata: metadata(input, models),
          passages: [],
        },
        select: { id: true, title: true },
      }),
    );
    coverSimulation(p, row.id, input);
    return reply.code(201).send({ scene: row });
  });
  app.put('/learning/library/scenes/:id', auth, async (request) => {
    const p = request.principal!,
      { id } = params.parse(request.params);
    requirePrivateAuthor(p);
    const input = body.parse(request.body);
    const models = await checkedModels(p.tenantId, p.userId, input);
    // tenantId must be in the WHERE: the gateway refreshes the scenes table only for a write
    // that names one row of one tenant, and refuses the update otherwise.
    const where = {
      id,
      tenantId: p.tenantId,
      ownerId: p.userId,
      mime,
      status: 'ready',
      storagePath: SCENE_STORAGE,
    };
    await withTenant(p.tenantId, async (db) => {
      const row = await db.learningSource.findFirst({ where, select: { metadata: true } });
      if (!row) throw new NotFoundError('Scene');
      // Markers and other studio data saved on the scene stay; only the description changes.
      const kept = { ...((row.metadata ?? {}) as Record<string, unknown>) };
      delete kept.thumbnail;
      delete kept.simulation;
      await db.learningSource.updateMany({
        where,
        data: {
          title: input.title,
          metadata: { ...kept, ...(metadata(input, models) as Record<string, unknown>) } as Prisma.InputJsonValue,
        },
      });
    });
    coverSimulation(p, id, input);
    return { scene: { id, title: input.title } };
  });
  app.get('/learning/library/scenes/:id', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = params.parse(request.params);
    const row = await withTenant(p.tenantId, (db) =>
      db.learningSource.findFirst({
        where: { id, ownerId: p.userId, mime, status: 'ready', storagePath: SCENE_STORAGE },
      }),
    );
    if (!row) throw new NotFoundError('Scene');
    reply.header('Cache-Control', 'private, no-store');
    const m = await readScene(row);
    return { id: row.id, title: row.title, project: m.scene?.project, view: m.scene?.view, models: m.models ?? [] };
  });
}
