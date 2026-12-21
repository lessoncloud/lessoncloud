import { randomUUID } from 'node:crypto';
import {
  dispatchHarnessOutbox,
  harnessV2Enabled,
  harnessConfiguration,
  HarnessConflict,
  ensureHarnessRun,
  prepareHarnessStep,
  withTenant,
  type Prisma,
  type TenantClient,
} from '@/lib/db';
import { HARNESS_LIMITS, type AuthPrincipal } from '@/lib/types';
import type { ApiEnv } from '../../env';
import type { JobProducer } from '../../lib/jobs';
import { ConflictError } from '../../lib/errors';
import { ASSIST_KINDS, assertDailyAllowance } from './usage';
/** A run is allowed ten minutes of work; one untouched for two hours lost its worker. */
export const ABANDONED_TASK_MS = 2 * 60 * 60 * 1000;

/**
 * Work whose worker vanished (a crash, a restart, a queue that was never drained) would otherwise
 * stay "queued" or "active" for ever and hold one of the owner's three running slots, so no new
 * lesson could be built. Mark it expired, with a reason the teacher can read, before counting.
 * Approvals keep their own 24-hour window; past it (plus a margin) they are expired too.
 */
export async function expireAbandonedTasks(db: TenantClient, ownerId: string, now = new Date()) {
  const idleSince = new Date(now.getTime() - ABANDONED_TASK_MS);
  const approvalSince = new Date(now.getTime() - HARNESS_LIMITS.approvalMs - 60 * 60 * 1000);
  const stopped = await db.learningTask.updateMany({
    where: { ownerId, status: { in: ['queued', 'active'] }, updatedAt: { lt: idleSince } },
    data: { status: 'expired', error: 'This work stopped without finishing. Start it again.' },
  });
  const unanswered = await db.learningTask.updateMany({
    where: { ownerId, status: 'awaiting_approval', updatedAt: { lt: approvalSince } },
    data: { status: 'expired', error: 'The approval window closed. Start it again.' },
  });
  return stopped.count + unanswered.count;
}

export async function enqueueLearningTask(
  env: ApiEnv,
  producer: JobProducer,
  p: AuthPrincipal,
  kind: string,
  input: unknown,
  prepare?: (db: TenantClient, taskId: string) => Promise<void>,
) {
  const v2Generation =
    harnessV2Enabled() &&
    ['agent_turn', 'plan_generate', 'plan_annotate', 'image_generate', 'mentor_answer'].includes(
      kind,
    );
  const configuration =
    v2Generation && kind !== 'agent_turn' ? await harnessConfiguration(p.userId) : undefined;
  const task = await withTenant(p.tenantId, async (db) => {
    await db.$queryRaw`SELECT id FROM users WHERE id=${p.userId}::uuid FOR UPDATE`;
    await expireAbandonedTasks(db, p.userId);
    await assertDailyAllowance(db, env, p, kind);
    if (
      (await db.learningTask.count({
        where: {
          ownerId: p.userId,
          status: { in: ['queued', 'active', 'awaiting_approval'] },
          // A conversation turn or outline draft in flight is not a running build.
          kind: { notIn: [...ASSIST_KINDS] },
        },
      })) >= (kind === 'extract' ? 20 : 3)
    )
      throw new ConflictError(
        'Your task limit is reached. Wait for running work to finish, then retry.',
      );
    const id = randomUUID();
    await prepare?.(db, id);
    const t = await db.learningTask.create({
      data: {
        id,
        tenantId: p.tenantId,
        ownerId: p.userId,
        kind,
        input: input as Prisma.InputJsonValue,
      },
    });
    const agentEngine = 'inngest';
    if (v2Generation) {
      await ensureHarnessRun(db, p.tenantId, p.userId, id, agentEngine);
      if (configuration)
        await prepareHarnessStep(p.tenantId, p.userId, id, 'content', kind, input, [], {
          db,
          configuration,
        });
      if (kind === 'agent_turn')
        await db.harnessOutbox.create({
          data: {
            tenantId: p.tenantId,
            ownerId: p.userId,
            runId: id,
            operationKey: `initial-${id}`,
          },
        });
    } else if (kind === 'agent_turn')
      await db.learningAgentRun.create({
        data: {
          id,
          tenantId: p.tenantId,
          ownerId: p.userId,
          engine: agentEngine,
        },
      });
    if (!v2Generation)
      await db.job.create({
        data: {
          id,
          tenantId: p.tenantId,
          queue: 'learning',
          entityType: 'learning_task',
          entityId: id,
          payload: { tenantId: p.tenantId, taskId: id },
          maxAttempts: 2,
        },
      });
    return v2Generation ? db.learningTask.findUniqueOrThrow({ where: { id } }) : t;
  }).catch((error) => {
    if (error instanceof HarnessConflict) throw new ConflictError(error.message);
    throw error;
  });
  if (v2Generation) {
    await dispatchHarnessOutbox(producer, task.id);
    return task;
  }
  const queued = await producer.enqueue({
    id: task.id,
    tenantId: p.tenantId,
    queue: 'learning',
    entityType: 'learning_task',
    entityId: task.id,
    payload: { tenantId: p.tenantId, taskId: task.id },
    maxAttempts: 2,
  });
  if (!queued.enqueued)
    return withTenant(p.tenantId, async (db) => {
      const error =
        'The background queue is unavailable. Your work is saved; retry when it returns.';
      await db.job.update({
        where: { id: task.id },
        data: { status: 'failed', error, finishedAt: new Date() },
      });
      return db.learningTask.update({ where: { id: task.id }, data: { status: 'failed', error } });
    });
  return task;
}
