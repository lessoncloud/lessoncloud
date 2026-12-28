import { gatewayQuery, rowsToObjects } from '@lessoncloud/db/db-gateway';
import { safeLearningEvent } from '../learning-hub/telemetry';
import { withTenant, type Prisma } from '@lessoncloud/db';
import type { ApiApp } from '../../lib/router';
import { z } from 'zod';
import { ConflictError, NotFoundError } from '../../lib/errors';
import { requirePrivateAuthor } from '../learning-hub/access';
export async function learningRunRoutes(app: ApiApp) {
  const auth = { preHandler: app.authenticate };
  app.post('/learning/agent/runs/:id/cancel', auth, async (request) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    return withTenant(p.tenantId, async (db) => {
      const task = await db.learningTask.findFirst({
        where: { id, ownerId: p.userId },
      });
      if (!task) throw new NotFoundError('Agent run');
      if (['completed', 'failed', 'cancelled'].includes(task.status))
        return { status: task.status };
      await db.learningTask.update({ where: { id }, data: { status: 'cancelled', error: null } });
      await db.job.updateMany({
        where: { id },
        data: { status: 'completed', result: { cancelled: true }, finishedAt: new Date() },
      });
      await db.learningAgentRun.updateMany({
        where: { id, ownerId: p.userId },
        data: { cancelledAt: new Date() },
      });
      await db.learningAgentEvent.create({
        data: { tenantId: p.tenantId, runId: id, payload: { type: 'cancelled' } },
      });
      return { status: 'cancelled' };
    });
  });
  app.get('/learning/agent/runs/:id/events', auth, async (request, reply) => {
    const p = request.principal!;
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const { after = 0 } = z
      .object({ after: z.coerce.number().int().nonnegative().default(0) })
      .parse(request.query);
    const task = await withTenant(p.tenantId, (db) =>
      db.learningTask.findFirst({ where: { id, ownerId: p.userId }, select: { status: true } }),
    );
    if (!task) throw new NotFoundError('Agent run');
    reply.header('Cache-Control', 'private, no-store');
    const read = (cursor: number) =>
      withTenant(p.tenantId, (db) =>
        db.learningAgentEvent.findMany({
          where: { runId: id, sequence: { gt: cursor } },
          orderBy: { sequence: 'asc' },
          take: 200,
        }),
      );
    const accept = typeof request.headers.accept === 'string' ? request.headers.accept : '';
    if (!accept.includes('text/event-stream')) {
      const events = await read(after);
      return {
        status: task.status,
        events: events.map((event) => ({ ...event, payload: safeLearningEvent(event.payload) })),
        nextCursor: events.at(-1)?.sequence ?? after,
      };
    }
    const last = Number(request.headers['last-event-id']);
    let cursor = Number.isSafeInteger(last) && last >= 0 ? Math.max(after, last) : after;
    const encoder = new TextEncoder();
    const initialStatus = task.status;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const write = (chunk: string) => controller.enqueue(encoder.encode(chunk));
        try {
          write('retry: 1000\n\n: connected\n\n');
          const until = Date.now() + 20_000;
          let currentStatus = initialStatus;
          let statusCheckedAt = 0;

          while (!request.signal.aborted && Date.now() < until) {
            const events = await read(cursor);
            for (const event of events) {
              write(
                `id: ${event.sequence}\ndata: ${JSON.stringify(safeLearningEvent(event.payload))}\n\n`,
              );
              cursor = event.sequence;
            }
            if (Date.now() - statusCheckedAt >= 1000) {
              const current = await withTenant(p.tenantId, (db) =>
                db.learningTask.findFirst({
                  where: { id, ownerId: p.userId },
                  select: { status: true },
                }),
              );
              currentStatus = current?.status ?? 'unavailable';
              statusCheckedAt = Date.now();
            }
            if (
              events.length < 200 &&
              ['completed', 'failed', 'cancelled', 'expired', 'unavailable'].includes(currentStatus)
            ) {
              write(`event: terminal\ndata: ${JSON.stringify({ status: currentStatus })}\n\n`);
              break;
            }
            if (events.length === 200) continue;
            write(': keepalive\n\n');
            await new Promise<void>((resolve) => {
              if (request.signal.aborted) {
                resolve();
                return;
              }
              const timer = setTimeout(() => {
                request.signal.removeEventListener('abort', onAbort);
                resolve();
              }, 200);
              const onAbort = () => {
                clearTimeout(timer);
                resolve();
              };
              request.signal.addEventListener('abort', onAbort, { once: true });
            });
          }
        } catch (error) {
          if (!request.signal.aborted) controller.error(error);
        } finally {
          try {
            controller.close();
          } catch {
            // Stream already closed by client abort.
          }
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'content-type': 'text/event-stream',
        'cache-control': 'private, no-store, no-transform',
        'content-encoding': 'identity',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      },
    });
  });
  /**
   * The caller's own AI calls and lesson builds from the last day, for the harness map: when each
   * ran, for which step, and how many tokens it used. Never what was asked or answered.
   */
  app.get('/learning/harness/requests', auth, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const p = request.principal!;
    const iso = (column: string) => `DATE_FORMAT(${column}, '%Y-%m-%dT%H:%i:%s.%fZ')`;
    const [jobs, tasks] = await gatewayQuery([
      {
        sql: `SELECT id, SUBSTRING(entity_id, 38) AS feature, status, error,
            ${iso('created_at')} AS createdAt, ${iso('started_at')} AS startedAt, ${iso('finished_at')} AS finishedAt,
            JSON_UNQUOTE(JSON_EXTRACT(payload, '$.trace.step')) AS step,
            JSON_UNQUOTE(JSON_EXTRACT(payload, '$.trace.label')) AS label,
            JSON_UNQUOTE(JSON_EXTRACT(payload, '$.trace.run')) AS run,
            CAST(JSON_EXTRACT(payload, '$.maxTokens') AS CHAR) AS maxTokens,
            CAST(JSON_EXTRACT(result, '$.usage.input') AS CHAR) AS tokensIn,
            CAST(JSON_EXTRACT(result, '$.usage.output') AS CHAR) AS tokensOut,
            CHAR_LENGTH(JSON_UNQUOTE(JSON_EXTRACT(result, '$.text'))) AS charsOut,
            CHAR_LENGTH(JSON_EXTRACT(payload, '$.messages')) AS charsIn
          FROM jobs
          -- Only ids are sorted: an answer can be over a megabyte, too much for MySQL's sort buffer.
          JOIN (SELECT id AS latest FROM jobs
            WHERE tenant_id = ? AND entity_type = 'ai_call' AND entity_id LIKE CONCAT(?, ':%')
              AND created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY
            ORDER BY created_at DESC LIMIT 200) recent ON recent.latest = jobs.id`,
        params: [p.tenantId, p.userId],
      },
      {
        sql: `SELECT id, status, error, progress, ${iso('created_at')} AS createdAt, ${iso('updated_at')} AS updatedAt,
            LEFT(JSON_UNQUOTE(JSON_EXTRACT(input, '$.context.outline.title')), 200) AS title
          FROM learning_tasks
          WHERE tenant_id = ? AND owner_id = ? AND kind = 'agent_turn'
            AND created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY
          ORDER BY created_at DESC LIMIT 20`,
        params: [p.tenantId, p.userId],
      },
    ]);
    const count = (value: unknown) => (value === null || value === undefined || value === 'null' ? null : Number(value));
    return {
      now: new Date().toISOString(),
      calls: rowsToObjects<Record<string, string | number | null>>(jobs!)
        .map((job) => ({
          ...job,
          maxTokens: count(job.maxTokens),
          tokensIn: count(job.tokensIn),
          tokensOut: count(job.tokensOut),
          charsIn: count(job.charsIn),
          charsOut: count(job.charsOut),
          createdAt: String(job.createdAt),
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      builds: rowsToObjects<Record<string, unknown>>(tasks!).map((task) => ({
        ...task,
        progress: typeof task.progress === 'string' ? JSON.parse(task.progress) : (task.progress ?? []),
      })),
    };
  });
  app.get('/learning/source-collections', auth, async (request) => ({
    collections: await withTenant(request.principal!.tenantId, (db) =>
      db.learningSourceCollection.findMany({
        where: { ownerId: request.principal!.userId },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
    ),
  }));
  const collection = z
    .object({
      title: z.string().trim().min(3).max(200),
      sourceIds: z.array(z.string().uuid()).max(20),
    })
    .strict();
  app.post('/learning/source-collections', auth, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const input = collection.parse(request.body);
    return reply.code(201).send(
      await withTenant(p.tenantId, async (db) => {
        const count = await db.learningSource.count({
          where: {
            id: { in: input.sourceIds },
            ownerId: p.userId,
            NOT: { mime: 'model/gltf-binary' },
          },
        });
        if (count !== new Set(input.sourceIds).size) throw new NotFoundError('Private source');
        return {
          collection: await db.learningSourceCollection.create({
            data: {
              ...input,
              sourceIds: [...new Set(input.sourceIds)] as Prisma.InputJsonValue,
              tenantId: p.tenantId,
              ownerId: p.userId,
            },
          }),
        };
      }),
    );
  });
  app.patch('/learning/source-collections/:id', auth, async (request) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const { revision, ...input } = collection
      .extend({ revision: z.number().int().nonnegative() })
      .parse(request.body);
    return withTenant(p.tenantId, async (db) => {
      const count = await db.learningSource.count({
        where: {
          id: { in: input.sourceIds },
          ownerId: p.userId,
          NOT: { mime: 'model/gltf-binary' },
        },
      });
      if (count !== new Set(input.sourceIds).size) throw new NotFoundError('Private source');
      const updated = await db.learningSourceCollection.updateMany({
        where: { id, ownerId: p.userId, revision },
        data: { ...input, revision: { increment: 1 } },
      });
      if (!updated.count)
        throw new ConflictError('Collection changed or is unavailable. Reload before editing.');
      return { saved: true };
    });
  });
}
