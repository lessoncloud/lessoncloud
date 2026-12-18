import { randomUUID } from 'node:crypto';
import { withTenant, type Prisma } from '@/lib/db';
import { UnrecoverableError } from '../lib/job-tracking';
import { setTimeout as pause } from 'node:timers/promises';

/** Durable visible prose; never feed planner JSON or hidden model reasoning into this sink. */
export function learningReplyStream(tenantId: string, taskId: string) {
  let attemptId = randomUUID(),
    text = '',
    pending = '',
    lastFlush = 0,
    lastSnapshot = 0;
  async function save(type: 'text-start' | 'text-delta' | 'text-end', delta?: string) {
    await withTenant(tenantId, async (db) => {
      await db.$queryRaw`SELECT id FROM learning_tasks WHERE id=${taskId}::uuid FOR UPDATE`;
      const task = await db.learningTask.findUniqueOrThrow({ where: { id: taskId } });
      if (task.status === 'cancelled') throw new UnrecoverableError('Generation stopped.');
      if (['completed', 'failed', 'expired'].includes(task.status))
        throw new UnrecoverableError('Generation is no longer active.');
      await db.learningAgentEvent.create({
        data: {
          tenantId,
          runId: taskId,
          payload: { type, attemptId, ...(delta ? { delta } : {}) },
        },
      });
      const previous =
        task.result && typeof task.result === 'object' && !Array.isArray(task.result)
          ? task.result
          : {};
      if (type !== 'text-delta' || Date.now() - lastSnapshot >= 1500) {
        await db.learningTask.update({
          where: { id: taskId },
          data: {
            result: {
              ...previous,
              partialResponse: text,
              streamAttemptId: attemptId,
            } as Prisma.InputJsonValue,
          },
        });
        lastSnapshot = Date.now();
      }
    });
    lastFlush = Date.now();
  }
  async function flush() {
    if (!pending) return;
    const delta = pending;
    pending = '';
    await save('text-delta', delta);
  }
  return {
    async run<T>(execute: (signal: AbortSignal) => Promise<T>): Promise<T> {
      const generation = new AbortController(),
        monitor = new AbortController();
      const watching = (async () => {
        while (!monitor.signal.aborted) {
          try {
            await pause(750, undefined, { signal: monitor.signal, ref: false });
            const task = await withTenant(tenantId, (db) =>
              db.learningTask.findUnique({
                where: { id: taskId },
                select: { status: true },
              }),
            );
            if (!task || ['cancelled', 'expired', 'failed'].includes(task.status)) {
              generation.abort(new UnrecoverableError('Generation stopped.'));
              return;
            }
          } catch (error) {
            if (!monitor.signal.aborted) generation.abort(error);
            return;
          }
        }
      })();
      try {
        return await execute(generation.signal);
      } finally {
        monitor.abort();
        await watching;
      }
    },
    async reset() {
      attemptId = randomUUID();
      text = '';
      pending = '';
      lastFlush = 0;
      lastSnapshot = 0;
      await save('text-start');
    },
    async delta(chunk: string) {
      if (text.length + chunk.length > 16000)
        throw new UnrecoverableError(
          'The response exceeded its conversation limit. Please ask a shorter question.',
        );
      text += chunk;
      pending += chunk;
      // The SSE reader polls on a 200 ms cadence. Batching at 180 ms keeps
      // visible updates responsive without a database transaction per token.
      if (Date.now() - lastFlush >= 180 || pending.length >= 512) await flush();
    },
    async finish() {
      await flush();
      await save('text-end');
    },
  };
}
