import { Inngest, NonRetriableError } from 'inngest';
import { withTenant, type Prisma } from '@/lib/db';
import type { TextAiConfig } from '@/lib/ai/text';
import type { QueueName } from '@/lib/types';
import { z } from 'zod/v3';
import { createLearningProcessor } from '../processors/learning';
import type { JobExecution } from '../lib/job-tracking';
import type { WorkerProducer } from '../lib/producer';

const runInput = z.object({
  tenantId: z.string().uuid(),
  taskId: z.string().uuid(),
  ownerId: z.string().uuid().optional(),
  dispatchId: z.string().uuid().optional(),
});
export const learningInngest = new Inngest({ id: 'void-space-learning' });

export function toInngestFailure(error: unknown): unknown {
  if (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'UnrecoverableError'
  ) {
    return new NonRetriableError(error instanceof Error ? error.message : String(error));
  }
  return error;
}

export function inngestEventForJob(params: {
  readonly id: string;
  readonly queue: QueueName;
  readonly tenantId: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly payload: Record<string, unknown>;
  readonly maxAttempts: number;
  readonly ts?: number;
}) {
  if (params.queue === 'learning') {
    const taskId = String(params.payload.taskId ?? params.entityId);
    const ownerId =
      typeof params.payload.ownerId === 'string' ? params.payload.ownerId : undefined;
    return {
      id: params.id,
      name: 'void/learning.requested' as const,
      ...(params.ts ? { ts: params.ts } : {}),
      data: {
        tenantId: params.tenantId,
        taskId,
        dispatchId: params.id,
        ...(ownerId ? { ownerId } : {}),
      },
    };
  }
  return {
    id: params.id,
    name: `void/${params.queue}.requested` as const,
    ...(params.ts ? { ts: params.ts } : {}),
    data: {
      jobId: params.id,
      tenantId: params.tenantId,
      entityType: params.entityType,
      entityId: params.entityId,
      maxAttempts: params.maxAttempts,
      payload: { ...params.payload, tenantId: params.tenantId },
    },
  };
}

export function createInngestWorkerProducer(): WorkerProducer {
  return {
    async enqueue({ id, queue, payload, maxAttempts }) {
      try {
        const tenantId = String(payload.tenantId ?? '');
        const entityId = String(
          payload.taskId ??
            payload.versionId ??
            payload.assetId ??
            payload.lessonReleaseId ??
            id,
        );
        const entityType =
          queue === 'learning'
            ? 'learning_task'
            : payload.lessonReleaseId
              ? 'lesson-release'
              : payload.versionId
                ? 'assetVersion'
                : 'asset';
        await learningInngest.send(
          inngestEventForJob({
            id,
            queue,
            tenantId,
            entityType,
            entityId,
            payload,
            maxAttempts,
          }),
        );
        return { enqueued: true };
      } catch (error) {
        return { enqueued: false, error: error instanceof Error ? error.message : String(error) };
      }
    },
    async close() {},
  };
}

/** Keep the recorded cause and make terminal progress match the terminal task state. */
export async function finalizeLearningFailure(data: z.infer<typeof runInput>) {
  await withTenant(data.tenantId, async (db) => {
    await db.$queryRaw`SELECT id FROM learning_tasks WHERE id=${data.taskId}::uuid FOR UPDATE`;
    const task = await db.learningTask.findFirst({
      where: data.ownerId
        ? { id: data.taskId, ownerId: data.ownerId }
        : { id: data.taskId },
    });
    if (!task || ['cancelled', 'completed', 'awaiting_approval', 'expired'].includes(task.status))
      return;
    const message =
      task.error &&
      task.error !== 'No configured text provider returned a valid response' &&
      !task.error.startsWith('The agent could not finish after retries.')
        ? task.error
        : 'The AI request could not finish. No changes were applied. Your inputs are saved; retry or continue editing manually.';
    const progress = Array.isArray(task.progress) ? (task.progress as { status?: string }[]) : [];
    await db.learningTask.update({
      where: { id: task.id },
      data: {
        status: 'failed',
        error: message,
        progress: progress.map((step) =>
          step.status === 'working' ? { ...step, status: 'failed' } : step,
        ) as Prisma.InputJsonValue,
      },
    });
    await db.job.updateMany({
      where: { id: data.dispatchId ?? task.id },
      data: { status: 'failed', error: message, finishedAt: new Date() },
    });
  });
}
export function createLearningRunFunction(textAi: TextAiConfig, stagingDir: string) {
  return learningInngest.createFunction(
    {
      id: 'private-learning-run',
      triggers: [{ event: 'void/learning.requested' }],
      retries: 1,
      concurrency: [{ limit: 4 }, { limit: 1, key: 'event.data.ownerId' }],
      timeouts: { finish: '10m' },
      onFailure: async ({ event }) => {
        const data = runInput.parse(event.data.event.data);
        await finalizeLearningFailure(data);
      },
    },
    async ({ event, step, attempt }) => {
      const data = runInput.parse(event.data);
      const processor = createLearningProcessor({
        textAi,
        stagingDir,
        checkpoint: async (id, execute) =>
          (await step.run(id, execute)) as Awaited<ReturnType<typeof execute>>,
      });
      let result: unknown;
      try {
        result = await processor({
          id: data.dispatchId ?? data.taskId,
          data: { tenantId: data.tenantId, taskId: data.taskId },
          opts: { attempts: 2 },
          attemptsMade: attempt,
        } as JobExecution<{ tenantId: string; taskId: string }>);
      } catch (error) {
        throw toInngestFailure(error);
      }
      return {
        taskId: data.taskId,
        segmentCompleted: true,
        paused: !!(result && typeof result === 'object' && 'paused' in result && result.paused),
      };
    },
  );
}
export async function dispatchLearningRun(data: {
  tenantId: string;
  taskId: string;
  ownerId: string;
  dispatchId?: string;
}) {
  await learningInngest.send({
    id: data.dispatchId ?? data.taskId,
    name: 'void/learning.requested',
    data,
  });
  await withTenant(data.tenantId, (db) =>
    db.learningAgentRun.updateMany({
      where: { id: data.taskId, ownerId: data.ownerId, dispatchedAt: null },
      data: { dispatchedAt: new Date() },
    }),
  );
  return { dispatched: true, taskId: data.taskId };
}
