/**
 * Pictures the AI draws for lesson sections that have no 3D model.
 *
 * A picture is a small WebP (about 50 KB) kept in its own `learning_sources` row, so it needs no
 * file storage. Its own mime type keeps it out of the teacher's sources, folders and model lists.
 */
import { createHash } from 'node:crypto';
import { withTenant, type Prisma } from '@lessoncloud/db';
import { z } from 'zod';
import type { ApiApp, ApiReply, ApiRequest } from '../../lib/router';
import { runAiJob, type AiConfig } from '../../lib/ai';
import { chargeCredits, requireCredits } from '../../lib/credit-ledger';
import { NotFoundError } from '../../lib/errors';
import { TASK_CREDITS } from '../../../../lib/credit-rates';

export const PICTURE_MIME = 'application/x-lessoncloud-picture';
/** A picture takes about 20 seconds, or longer when other jobs are waiting. */
const PICTURE_MS = 80_000;
const STYLE =
  'Clean modern textbook illustration, accurate, soft natural colours, plain light background, one clear subject. ' +
  'No text, letters, numbers, labels, arrows with words, logos or watermarks anywhere.';

type Row = { mime: string; metadata: Prisma.JsonValue | null };

export const isPicture = (source: { mime: string } | null | undefined) => source?.mime === PICTURE_MIME;

/** Call only after access to the lesson or the picture was checked. */
export function sendPicture(request: ApiRequest, reply: ApiReply, source: Row) {
  const data = (source.metadata as { data?: unknown } | null)?.data;
  if (typeof data !== 'string') throw new NotFoundError('Picture');
  const bytes = Buffer.from(data, 'base64');
  const etag = `"${createHash('sha256').update(bytes).digest('base64url').slice(0, 32)}"`;
  reply.header('ETag', etag).header('Cache-Control', 'private, no-cache').header('X-Content-Type-Options', 'nosniff');
  if (request.headers['if-none-match'] === etag) return reply.code(304).send();
  return reply.header('Content-Length', bytes.length).type('image/webp').send(bytes);
}

/** Draws and stores one picture. Returns null when it can't: a lesson never waits on or fails for one. */
export async function drawPicture(ai: AiConfig, scene: string, title: string) {
  const left = ai.deadline ? ai.deadline - Date.now() : Infinity;
  // Less time than a picture usually takes would only spend the credits.
  if (left < 30_000) return null;
  try {
    const price = TASK_CREDITS.image_generate!;
    if (ai.checkBalance) await requireCredits(ai, price);
    const made = await runAiJob<{ base64?: string }>(
      ai,
      {
        type: 'image',
        prompt: `${scene.slice(0, 1200)}\n${STYLE}`,
        size: '1024x576',
        ...(ai.trace ? { trace: { ...ai.trace, run: ai.runId ?? ai.lessonPlanId } } : {}),
      },
      Math.min(PICTURE_MS, left),
      // The picture is kept with the lesson. Left here it would be a megabyte in every look at the queue.
      async (_, id) => {
        await withTenant(ai.tenantId, (db) =>
          db.job.updateMany({
            where: {
              tenantId: ai.tenantId,
              // Also the person's older ones, left behind when the connection broke at this point.
              OR: [
                { id },
                {
                  entityType: 'ai_call',
                  entityId: `${ai.userId}:lesson_picture`,
                  status: 'completed',
                  finishedAt: { lt: new Date(Date.now() - 10 * 60_000) },
                },
              ],
            },
            data: { result: { stored: true } },
          }),
        );
      },
      'lesson_picture',
    );
    if (!made.base64) return null;
    const { default: sharp } = await import('sharp');
    const bytes = await sharp(Buffer.from(made.base64, 'base64')).webp({ quality: 82 }).toBuffer();
    const row = await withTenant(ai.tenantId, (db) =>
      db.learningSource.create({
        data: {
          tenantId: ai.tenantId,
          ownerId: ai.userId,
          title: title.slice(0, 200),
          mime: PICTURE_MIME,
          status: 'ready',
          passages: [],
          metadata: { generated: true, size: bytes.length, data: bytes.toString('base64') },
        },
        select: { id: true },
      }),
    );
    // Charged only for a picture that was saved.
    await chargeCredits(ai, `ai:lesson_picture:${row.id}`, price, { lessonPlanId: ai.lessonPlanId });
    return { kind: 'picture' as const, sourceId: row.id, title: title.slice(0, 200) };
  } catch (error) {
    console.warn('[pictures] skipped:', (error as Error).message);
    return null;
  }
}

export function pictureRoutes(app: ApiApp) {
  app.get('/learning/pictures/:id', { preHandler: app.authenticate }, async (request, reply) => {
    const p = request.principal!,
      { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const source = await withTenant(p.tenantId, (db) =>
      db.learningSource.findFirst({ where: { id, ownerId: p.userId, status: 'ready', mime: PICTURE_MIME } }),
    );
    if (!source) throw new NotFoundError('Picture');
    return sendPicture(request, reply, source);
  });
}
