import { randomUUID } from 'node:crypto';
import { withTenant, type Prisma, type TenantClient } from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';
import type { ApiEnv } from '../../env';
import type { JobProducer } from '../../lib/jobs';
import { ConflictError } from '../../lib/errors';
import { ASSIST_KINDS, assertDailyAllowance } from './usage';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { chargeCredits, postCredits, requireCredits } from '../../lib/credit-ledger';
import { TASK_CREDITS, TASK_ESTIMATE } from '../../../../lib/credit-rates';

/** The fixed price of a background task; a revision of an existing lesson costs less than a build. */
export function taskCredits(kind: string, input: unknown) {
  if (kind === 'plan_generate' && (input as { baseRevision?: unknown })?.baseRevision !== undefined)
    return TASK_CREDITS.plan_revise ?? 0;
  return TASK_CREDITS[kind] ?? 0;
}

/** The lesson a task works on, when it names one (a revision or an update of a saved lesson). */
function taskLesson(input: unknown): string | null {
  const i = input as { planId?: unknown; context?: { plan?: { id?: unknown } } } | null;
  const id = i?.planId ?? i?.context?.plan?.id;
  return typeof id === 'string' && id ? id : null;
}

/**
 * Gives back the price of background tasks that failed or never ran. Idempotent: each refund has its
 * own ledger key, and only what was actually charged is returned.
 */
export async function refundFailedTasks(p: Pick<AuthPrincipal, 'userId' | 'tenantId'>) {
  const [found] = await gatewayQuery([
    {
      sql: `SELECT t.id, CAST(-c.delta AS CHAR), c.lesson_plan_id FROM learning_tasks t
        JOIN credit_transactions c ON c.user_id = t.owner_id AND c.event_key = CONCAT('task:', t.id)
        LEFT JOIN credit_transactions r ON r.user_id = t.owner_id AND r.event_key = CONCAT('refund:', t.id)
        WHERE t.owner_id = ? AND t.tenant_id = ? AND t.status IN ('failed', 'expired')
          AND r.id IS NULL AND c.delta < 0 AND t.created_at > UTC_TIMESTAMP() - INTERVAL 30 DAY
        LIMIT 20`,
      params: [p.userId, p.tenantId],
    },
  ]);
  for (const [id, amount, lessonPlanId] of (found?.rows ?? []) as [string, string, string | null][])
    await postCredits(p, `refund:${id}`, 'adjustment', Number(amount), { lessonPlanId }).catch((e: Error) =>
      console.warn('[credits] refund failed', id, e.message),
    );
}
/** A run is allowed ten minutes of work; one untouched for two hours lost its worker. */
export const ABANDONED_TASK_MS = 2 * 60 * 60 * 1000;
/** Lessons are written inside the web app, where nothing runs longer than five minutes. */
export const ABANDONED_TURN_MS = 6 * 60 * 1000;

/**
 * Work whose worker vanished (a crash, a restart, a queue that was never drained) would otherwise
 * stay "queued" or "active" for ever and hold one of the owner's three running slots, so no new
 * lesson could be built. Mark it expired, with a reason the teacher can read, before counting.
 */
export async function expireAbandonedTasks(db: TenantClient, ownerId: string, now = new Date()) {
  const idleSince = new Date(now.getTime() - ABANDONED_TASK_MS);
  const turnIdleSince = new Date(now.getTime() - ABANDONED_TURN_MS);
  const stopped = await db.learningTask.updateMany({
    where: {
      ownerId,
      OR: [
        { status: { in: ['queued', 'active'] }, updatedAt: { lt: idleSince } },
        { status: 'active', kind: 'agent_turn', updatedAt: { lt: turnIdleSince } },
      ],
    },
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
  const price = taskCredits(kind, input);
  const needed = Math.max(price, TASK_ESTIMATE[kind] ?? 0);
  if (needed) {
    await refundFailedTasks(p).catch(() => undefined);
    await requireCredits(p, needed);
  }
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
  // Charged once queued; refundFailedTasks gives it back if the task fails or never runs.
  if (price)
    await chargeCredits(p, `task:${task.id}`, price, { lessonPlanId: taskLesson(input) ?? task.id });
  return task;
}
