import { processEmailEnv, sendTemplateEmail } from '../../lib/emails';
import { randomUUID } from 'node:crypto';
import { withTenant, type Prisma, type TenantClient } from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';
import type { ApiEnv } from '../../env';
import type { JobProducer } from '../../lib/jobs';
import { ConflictError } from '../../lib/errors';
import { assertFeatureOn } from '../../lib/switches';
import { ASSIST_KINDS, assertDailyAllowance } from './usage';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { chargeCredits, postCredits, requireCredits, TASK_LABEL } from '../../lib/credit-ledger';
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
 * What a task cost its owner: the fixed price charged when it was queued, plus the AI answers it ran
 * up while working (Leo's lessons are charged per answer). Answers are linked to the task, or to the
 * lesson it revises; answers from before that link existed are matched by the task's own run window.
 */
const TASK_COST_SQL = `COALESCE((SELECT -c.delta FROM credit_transactions c
    WHERE c.user_id = t.owner_id AND c.event_key = CONCAT('task:', t.id) AND c.delta < 0), 0)
  + COALESCE((SELECT -SUM(u.delta) FROM credit_transactions u
    WHERE u.user_id = t.owner_id AND u.event_type = 'usage' AND u.delta < 0 AND u.event_key LIKE 'ai:%'
      AND (u.lesson_plan_id = t.id
        OR (u.created_at BETWEEN t.created_at AND t.updated_at + INTERVAL 15 MINUTE
          AND (u.lesson_plan_id = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(t.input, '$.planId')),
                 JSON_UNQUOTE(JSON_EXTRACT(t.input, '$.context.plan.id')))
            OR (u.lesson_plan_id IS NULL AND u.event_key LIKE 'ai:lesson\\_writer:%'))))), 0)`;

/** Failed or expired tasks from the last 30 days that cost something and were not refunded yet. */
const UNREFUNDED_SQL = `t.status IN ('failed', 'expired')
  AND t.created_at > UTC_TIMESTAMP() - INTERVAL 30 DAY
  AND NOT EXISTS (SELECT 1 FROM credit_transactions r
    WHERE r.user_id = t.owner_id AND r.event_key = CONCAT('refund:', t.id))`;

/**
 * Gives back everything a failed or abandoned task cost. Idempotent: each refund has its own ledger
 * key (`refund:<task>`), so a task is refunded once however often this runs.
 */
export async function refundFailedTasks(p: Pick<AuthPrincipal, 'userId' | 'tenantId'>) {
  const [found] = await gatewayQuery([
    {
      sql: `SELECT id, CAST(cost AS CHAR), lesson, kind FROM (
          SELECT t.id, t.kind, (${TASK_COST_SQL}) AS cost,
            COALESCE(JSON_UNQUOTE(JSON_EXTRACT(t.input, '$.planId')),
              JSON_UNQUOTE(JSON_EXTRACT(t.input, '$.context.plan.id')), t.id) AS lesson
          FROM learning_tasks t
          WHERE t.owner_id = ? AND t.tenant_id = ? AND ${UNREFUNDED_SQL}
        ) x WHERE cost > 0 LIMIT 20`,
      params: [p.userId, p.tenantId],
    },
  ]);
  for (const [id, amount, lessonPlanId, kind] of (found?.rows ?? []) as [string, string, string | null, string][]) {
    const refunded = await postCredits(p, `refund:${id}`, 'adjustment', Number(amount), { lessonPlanId }).catch(
      (e: Error) => {
        console.warn('[credits] refund failed', id, e.message);
        return false;
      },
    );
    if (refunded)
      await sendTemplateEmail(processEmailEnv(), 'ai_task_refunded', { userId: p.userId }, {
        taskTitle: TASK_LABEL[kind] ?? 'Your AI work',
        credits: Number(amount).toLocaleString('en-US'),
      });
  }
}
/** Lessons are written inside the web app, where nothing runs longer than five minutes. */
export const ABANDONED_TURN_MS = 6 * 60 * 1000;
/** A run is allowed ten minutes of work; one untouched for an hour lost its worker. */
export const ABANDONED_TASK_MS = 60 * 60 * 1000;

const ABANDONED_MESSAGE = 'This work stopped without finishing. Your credits were refunded. Start it again.';

/**
 * The daily sweep, across every workspace: work whose worker vanished is marked expired (and its
 * queue row failed, so a worker that comes back stops on it), then every failed or expired task
 * that was charged and not yet refunded gets its credits back. Safe to run any number of times.
 */
export async function sweepAbandonedTasks() {
  const hours = ABANDONED_TASK_MS / 3_600_000;
  const [, expired] = await gatewayQuery([
    {
      sql: `UPDATE jobs j JOIN learning_tasks t ON t.id = j.entity_id
        SET j.status = 'failed', j.error = 'The task stopped without finishing.',
            j.finished_at = UTC_TIMESTAMP(3), j.updated_at = UTC_TIMESTAMP(3)
        WHERE j.queue = 'learning' AND j.status IN ('queued', 'active')
          AND (t.status NOT IN ('queued', 'active') OR t.updated_at < UTC_TIMESTAMP(3) - INTERVAL ${hours} HOUR)`,
      params: [],
    },
    {
      sql: `UPDATE learning_tasks SET status = 'expired', error = ?, updated_at = UTC_TIMESTAMP(3)
        WHERE status IN ('queued', 'active') AND updated_at < UTC_TIMESTAMP(3) - INTERVAL ${hours} HOUR`,
      params: [ABANDONED_MESSAGE],
    },
  ]);
  const [owners] = await gatewayQuery([
    {
      sql: `SELECT DISTINCT t.owner_id, t.tenant_id FROM learning_tasks t
        WHERE ${UNREFUNDED_SQL} AND (${TASK_COST_SQL}) > 0
        LIMIT 500`,
      params: [],
    },
  ]);
  let refundedOwners = 0;
  for (const [userId, tenantId] of (owners?.rows ?? []) as [string, string][]) {
    await refundFailedTasks({ userId, tenantId })
      .then(() => refundedOwners++)
      .catch((e: Error) => console.warn('[credits] task refund sweep failed', userId, e.message));
  }
  return { expired: Number(expired?.affectedRows ?? 0), refundedOwners };
}

const SWEEP_EVERY_MS = 10 * 60 * 1000;
let lastSweep = 0;

/**
 * Runs the sweep at most every ten minutes per server instance, after the response is sent, so
 * stuck work is closed and refunded within about an hour without waiting for the daily cron.
 */
export function sweepAbandonedTasksSoon() {
  const now = Date.now();
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  const run = () =>
    sweepAbandonedTasks().catch((e: Error) => {
      lastSweep = 0;
      console.warn('[tasks] sweep failed', e.message);
    });
  void import('next/server')
    .then(({ after }) => after(run))
    .catch(() => void run());
}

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
    data: { status: 'expired', error: ABANDONED_MESSAGE },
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
  // Reading an attached file and exporting a lesson use no AI.
  if (!['extract', 'plan_export'].includes(kind)) assertFeatureOn(kind === 'image_generate' ? 'pictures' : 'ai');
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
