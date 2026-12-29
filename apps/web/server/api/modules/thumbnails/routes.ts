import { z } from 'zod';
import { withTenant } from '@lessoncloud/db';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import type { ApiApp } from '@/server/api/lib/router';
import { NotFoundError } from '../../lib/errors';
import { requireCredits } from '../../lib/credit-ledger';
import { THUMBNAIL_CREDITS } from '@/lib/credit-rates';
import {
  createThumbnail,
  lessonThumbnailPrompt,
  sceneThumbnailPrompt,
  type ThumbnailType,
} from '../../lib/thumbnails';
import { requirePrivateAuthor } from '../learning-hub/access';
import { SCENE_STORAGE } from '../learning-agent/scenes';

const params = z.object({ type: z.enum(['lesson', 'scene']), id: z.string().uuid() });

/**
 * Cover pictures. A lesson's picture is found by its lesson or any of its releases (Discover and
 * the lesson lists use release ids); anyone may see it once the lesson is public on Discover,
 * otherwise only its workspace. A simulation's picture is public while it is listed publicly.
 */
export async function thumbnailRoutes(app: ApiApp): Promise<void> {
  const auth = { preHandler: app.authenticate };

  app.get('/thumbnails/:type/:id', { preHandler: app.optionalAuth }, async (request, reply) => {
    const { type, id } = params.parse(request.params);
    const [r] = await gatewayQuery([
      type === 'lesson'
        ? {
            sql: `SELECT c.image, c.mime, c.tenant_id, CAST(UNIX_TIMESTAMP(c.updated_at) * 1000 AS UNSIGNED),
                EXISTS (SELECT 1 FROM lesson_plan_releases p
                  WHERE p.plan_id = c.target_id AND p.visibility = 'public' AND p.reviewed = 1)
              FROM content_thumbnails c
              WHERE c.target_type = 'lesson'
                AND c.target_id = COALESCE((SELECT r.plan_id FROM lesson_plan_releases r WHERE r.id = ?), ?)`,
            params: [id, id],
          }
        : {
            sql: `SELECT c.image, c.mime, c.tenant_id, CAST(UNIX_TIMESTAMP(c.updated_at) * 1000 AS UNSIGNED),
                EXISTS (SELECT 1 FROM learning_sources s
                  WHERE s.id = c.target_id AND JSON_EXTRACT(s.metadata, '$.listed') IS NOT NULL
                    AND JSON_EXTRACT(s.metadata, '$.shareNonce') IS NOT NULL)
              FROM content_thumbnails c WHERE c.target_type = 'scene' AND c.target_id = ?`,
            params: [id],
          },
    ]);
    const row = r?.rows?.[0] as [string, string, string, string | number, number | string] | undefined;
    const isPublic = !!row && Number(row[4]) === 1;
    if (!row || (!isPublic && request.principal?.tenantId !== row[2])) {
      // Cards fall back to drawn art; don't ask again for a few minutes.
      reply.header('Cache-Control', 'private, max-age=300');
      throw new NotFoundError('Thumbnail');
    }
    const etag = `"t${row[3]}"`;
    reply
      .header('ETag', etag)
      .header('Cache-Control', isPublic ? 'public, max-age=3600, s-maxage=86400' : 'private, max-age=3600')
      .header('X-Content-Type-Options', 'nosniff');
    if (request.headers['if-none-match'] === etag) return reply.code(304).send();
    return reply.type(row[1]).send(Buffer.from(row[0], 'base64'));
  });

  /** Draws a new picture for the owner's lesson or simulation, charging the small cover price. */
  app.post('/thumbnails/:type/:id/regenerate', auth, async (request) => {
    const { type, id } = params.parse(request.params);
    const p = request.principal!;
    requirePrivateAuthor(p);
    const target = await ownTarget(p, type, id);
    await requireCredits(p, THUMBNAIL_CREDITS);
    await createThumbnail({
      who: p,
      type,
      targetId: target.id,
      ownerId: p.userId,
      prompt: target.prompt,
      charge: true,
      replace: true,
      ...(type === 'lesson' ? { lessonPlanId: target.id } : {}),
    });
    return { ok: true, url: `/api/v1/thumbnails/${type}/${target.id}?v=${Date.now()}` };
  });
}

async function ownTarget(p: { tenantId: string; userId: string }, type: ThumbnailType, id: string) {
  return withTenant(p.tenantId, async (db) => {
    if (type === 'lesson') {
      const release = await db.lessonPlanRelease.findFirst({
        where: { id, ownerId: p.userId },
        select: { planId: true },
      });
      const plan = await db.lessonPlan.findFirst({
        where: { id: release?.planId ?? id, ownerId: p.userId },
        select: { id: true, definition: true },
      });
      if (!plan) throw new NotFoundError('Own lesson');
      return { id: plan.id, prompt: lessonThumbnailPrompt(plan.definition) };
    }
    const scene = await db.learningSource.findFirst({
      where: { id, ownerId: p.userId, storagePath: SCENE_STORAGE },
      select: { id: true, title: true, metadata: true },
    });
    if (!scene) throw new NotFoundError('Own simulation');
    const project = (scene.metadata as { scene?: { project?: unknown } } | null)?.scene?.project;
    return { id: scene.id, prompt: sceneThumbnailPrompt(scene.title, project) };
  });
}
