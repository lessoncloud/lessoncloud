import { storageUsage } from './storage-usage';
import { usedAssets } from './used-assets';
import { redirectModel } from '../learning-agent/model-storage';
import { isScene, sendScene } from '../learning-agent/scenes';
import { isStoredImage, PICTURE_MIME, sendPicture } from '../learning-agent/pictures';
import { isLearningStoragePath, withTenant, type Prisma } from '@lessoncloud/db';
import { type AuthPrincipal } from '@lessoncloud/types';
import type { ApiApp } from '@/server/api/lib/router';
import { z } from 'zod';
import type { ApiEnv } from '../../env';
import { DOCUMENT_MIME, DocumentError, MAX_PASSAGES, PASSAGE_LIMIT, SOURCE_TEXT_LIMIT } from '../../../../lib/document-text';
import { NotFoundError, ValidationError } from '../../lib/errors';
import { parseBody } from '../../lib/http';
import { sendPrivateFile } from '../../lib/private-files';
import { readWebPage } from '../../lib/web-page';
import { requirePrivateAuthor } from './access';
import {
  ABANDONED_TURN_MS,
  expireAbandonedTasks,
  refundFailedTasks,
  sweepAbandonedTasksSoon,
} from './tasks';
import type { TenantClient } from '@lessoncloud/db';
import { safeLearningProgress } from './telemetry';
const uuid = z.string().uuid();
const params = z.object({ id: uuid });
const title = z.string().trim().min(3).max(200);
const fileTitle = z.string().trim().min(1).max(200);
export async function learningHubRoutes(
  app: ApiApp,
  { env }: { env: ApiEnv },
) {
  const auth = { preHandler: app.authenticate };
  const saveSource = (
    p: AuthPrincipal,
    data: { title: string; mime: string; passages: readonly unknown[]; metadata: Record<string, unknown> },
  ) =>
    withTenant(p.tenantId, (db) =>
      db.learningSource.create({
        data: {
          tenantId: p.tenantId, ownerId: p.userId, title: data.title, mime: data.mime, status: 'ready',
          passages: data.passages as Prisma.InputJsonValue, metadata: data.metadata as Prisma.InputJsonValue,
        },
        select: { id: true, title: true, mime: true, status: true },
      }),
    );
  app.get('/learning/storage/usage', auth, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return storageUsage(request.principal!, env);
  });
  app.get('/learning/used-assets', auth, async (request) => usedAssets(request.principal!));
  app.get('/learning/sources', auth, async (request) => {
    const p = request.principal!;
    // An uploaded image keeps its bytes in the metadata; they never belong in a list.
    const rows = await withTenant(p.tenantId, (db) =>
      db.$queryRaw<
        { id: string; title: string; mime: string; metadata: unknown; status: string; passages: unknown; error: string | null; createdAt: Date }[]
      >`SELECT id, title, mime, JSON_REMOVE(metadata, '$.data') AS metadata, status, passages, error, created_at AS createdAt
        FROM learning_sources
        WHERE tenant_id = ${p.tenantId} AND owner_id = ${p.userId}
          AND mime NOT IN ('model/gltf-binary', 'application/x-void-model-views', ${PICTURE_MIME})
        ORDER BY created_at DESC LIMIT 100`,
    );
    // MySQL returns JSON already read; MariaDB returned its text.
    const read = (value: unknown) => (typeof value === 'string' ? JSON.parse(value) : value);
    return { sources: rows.map((r) => ({ ...r, metadata: read(r.metadata), passages: read(r.passages) ?? [] })) };
  });
  app.post('/learning/sources', auth, async (request, reply) => {
    requirePrivateAuthor(request.principal!);
    const input = parseBody(
      z.object({ title, text: z.string().trim().min(20).max(100000) }).strict(),
      request.body,
    );
    const p = request.principal!;
    const paragraphs = input.text
      .split(/\n\s*\n|\n/)
      .filter(Boolean)
      .flatMap((line) => line.match(/[\s\S]{1,2500}/g) ?? [])
      .slice(0, 100)
      .map((text, i) => ({ id: `p${i + 1}`, page: 1, text }));
    const source = await withTenant(p.tenantId, (db) =>
      db.learningSource.create({
        data: {
          tenantId: p.tenantId,
          ownerId: p.userId,
          title: input.title,
          mime: 'text/plain',
          passages: paragraphs,
        },
      }),
    );
    return reply.code(201).send({ source });
  });
  /** A document whose words were read in the browser (`lib/document-text.ts`). The file itself is not kept. */
  app.post('/learning/sources/documents', { ...auth, bodyLimit: 2 * 1024 * 1024 }, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const input = parseBody(
      z
        .object({
          title: fileTitle,
          mime: z.enum(Object.values(DOCUMENT_MIME) as [string, ...string[]]),
          size: z.number().int().positive().max(100 * 1024 * 1024),
          pages: z.number().int().min(1).max(20_000),
          cut: z.boolean(),
          passages: z
            .array(
              z
                .object({ id: z.string().regex(/^p\d{1,4}$/), page: z.number().int().min(1).max(20_000), text: z.string().trim().min(1).max(PASSAGE_LIMIT) })
                .strict(),
            )
            .min(1)
            .max(MAX_PASSAGES),
        })
        .strict(),
      request.body,
    );
    if (input.passages.reduce((n, x) => n + x.text.length, 0) > SOURCE_TEXT_LIMIT)
      throw new ValidationError('This document is too long. Split it and upload the part you need.');
    const { title, mime, passages, ...metadata } = input;
    const source = await saveSource(p, { title, mime, passages, metadata });
    return reply.code(201).send({ source });
  });
  /** An image, kept as a small WebP in its own row, as the AI pictures are. */
  app.post('/learning/sources/images', { ...auth, bodyLimit: 4 * 1024 * 1024 }, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const input = parseBody(
      z.object({ title: fileTitle, data: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/).max(4 * 1024 * 1024) }).strict(),
      request.body,
    );
    const { default: sharp } = await import('sharp');
    const bytes = await sharp(Buffer.from(input.data, 'base64'), { limitInputPixels: 50_000_000 })
      .rotate()
      .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer()
      .catch(() => {
        throw new ValidationError('This image is damaged or in a format that can’t be read. Save it as PNG or JPEG and upload that.');
      });
    const source = await saveSource(p, {
      title: input.title, mime: 'image/webp', passages: [], metadata: { size: bytes.length, data: bytes.toString('base64') },
    });
    return reply.code(201).send({ source });
  });
  app.post('/learning/sources/links', { ...auth, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const { urls } = parseBody(
      z.object({ urls: z.array(z.string().url().max(2000)).min(1).max(20) }).strict(),
      request.body,
    );
    const waiting = [...new Set(urls)];
    const results: { url: string; sourceId?: string; title?: string; error?: string }[] = waiting.map((url) => ({ url }));
    let at = 0;
    const next = async (): Promise<void> => {
      const i = results.findIndex((r, n) => n >= at && !r.sourceId && !r.error);
      if (i < 0) return;
      at = i + 1;
      const result = results[i]!;
      try {
        const page = await readWebPage(result.url);
        const source = await saveSource(p, {
          title: page.title, mime: 'text/html', passages: page.passages, metadata: { url: page.url, pages: page.pages, cut: page.cut },
        });
        Object.assign(result, { sourceId: source.id, title: source.title });
      } catch (error) {
        if (!(error instanceof DocumentError)) request.log.error({ err: error }, 'link import failed');
        result.error = error instanceof DocumentError ? error.message : 'This page couldn’t be saved. Try again.';
      }
      return next();
    };
    await Promise.all([next(), next(), next(), next()]);
    return reply.code(201).send({ results });
  });
  app.get('/learning/sources/:id/file', auth, async (request, reply) => {
    const { id } = params.parse(request.params),
      p = request.principal!;
    const source = await withTenant(p.tenantId, (db) =>
      db.learningSource.findFirst({ where: { id, ownerId: p.userId } }),
    );
    if (isScene(source) && source!.status === 'ready' && source!.mime === 'model/gltf-binary')
      return sendScene(env, request, reply, source!);
    if (
      source?.storagePath === 'mss:glb' &&
      source.status === 'ready' &&
      source.mime === 'model/gltf-binary'
    )
      return redirectModel(env, source, reply, request.method);
    if (source?.status === 'ready' && isStoredImage(source)) return sendPicture(request, reply, source);
    // Of a document or a page, the words Leo reads are what is kept.
    if (source?.status === 'ready' && !source.storagePath && Array.isArray(source.passages) && source.passages.length) {
      const { url } = (source.metadata ?? {}) as { url?: string };
      return reply
        .header('Cache-Control', 'private, no-store')
        .header('X-Content-Type-Options', 'nosniff')
        .type('text/plain; charset=utf-8')
        .send(
          [source.title, url, ...(source.passages as { text: string }[]).map((x) => x.text)].filter(Boolean).join('\n\n'),
        );
    }
    if (!source?.storagePath || !isLearningStoragePath(source.storagePath, env.STAGING_DIR))
      throw new NotFoundError('Private source');
    if (!source.mime.startsWith('image/'))
      reply
        .header(
          'Content-Disposition',
          `attachment; filename*=UTF-8''${encodeURIComponent(source.title)}`,
        )
        .header('Content-Security-Policy', "sandbox; default-src 'none'");
    return sendPrivateFile(request, reply, source.storagePath, source.mime, env.STAGING_DIR);
  });
  app.get('/learning/tasks/:id', auth, async (request) => {
    const { id } = params.parse(request.params),
      p = request.principal!;
    const own = (db: TenantClient) => db.learningTask.findFirst({ where: { id, ownerId: p.userId } });
    let task = await withTenant(p.tenantId, own);
    if (!task) throw new NotFoundError('Own learning task');
    // Work that died can't say so itself; it is closed (and refunded below) when its owner looks at it.
    if (['queued', 'active'].includes(task.status) && Date.now() - task.updatedAt.getTime() > ABANDONED_TURN_MS)
      task = await withTenant(p.tenantId, async (db) => {
        await expireAbandonedTasks(db, p.userId);
        return (await own(db)) ?? task!;
      });
    if (['failed', 'expired'].includes(task.status))
      await refundFailedTasks(p).catch(() => undefined);
    sweepAbandonedTasksSoon();
    return { task: { ...task, progress: safeLearningProgress(task.progress) } };
  });
}
