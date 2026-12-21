import { randomUUID } from 'node:crypto';
import { withTenant, type Prisma, type TenantClient } from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';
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
 */
export async function expireAbandonedTasks(db: TenantClient, ownerId: string, now = new Date()) {
  const idleSince = new Date(now.getTime() - ABANDONED_TASK_MS);
  const stopped = await db.learningTask.updateMany({
    where: { ownerId, status: { in: ['queued', 'active'] }, updatedAt: { lt: idleSince } },
    data: { status: 'expired', error: 'This work stopped without finishing. Start it again.' },
  });
  return stopped.count;
}

/**
 * Saves a learning task and its queued row in the `jobs` table, then returns. Leo claims the row
 * through jobs.php, does the AI work and posts the result; the browser polls the task.
 */
export async function enqueueLearningTask(
  env: ApiEnv,
  producer: JobProducer,
  p: AuthPrincipal,
  kind: string,
  input: unknown,
  prepare?: (db: TenantClient, taskId: string) => Promise<void>,
) {
  const task = await withTenant(p.tenantId, async (db) => {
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
    if (kind === 'agent_turn')
      await db.learningAgentRun.create({
        data: { id, tenantId: p.tenantId, ownerId: p.userId, engine: 'leo' },
      });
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
    return t;
  });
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
      const error = 'The job could not be queued. Your work is saved; retry shortly.';
      await db.job.update({
        where: { id: task.id },
        data: { status: 'failed', error, finishedAt: new Date() },
      });
      return db.learningTask.update({ where: { id: task.id }, data: { status: 'failed', error } });
    });
  return task;
}
