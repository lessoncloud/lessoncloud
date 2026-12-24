import { randomUUID } from 'node:crypto';
import { withTenant, type Prisma, type TenantClient } from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';
import type { ApiEnv } from '../../env';
import type { JobProducer } from '../../lib/jobs';
import { AppError, ConflictError } from '../../lib/errors';
import { exportLesson } from '../lesson-plans/exports';
import { extractSource } from './documents/source';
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

/** Reading a document and writing a PDF need no AI, so they run here and never wait for Leo. */
const DIRECT_KINDS = new Set(['extract', 'plan_export']);

/** `error` is VARCHAR(191). Only messages written for people are shown; the rest are logged. */
export function taskError(error: unknown, fallback: string): string {
  if (error instanceof AppError && error.statusCode < 500) return error.message.slice(0, 191);
  console.error('[learning] task failed:', error);
  return fallback;
}

async function runDirectTask(
  env: ApiEnv,
  p: AuthPrincipal,
  task: { id: string; kind: string },
  input: unknown,
) {
  let data: Prisma.LearningTaskUpdateInput;
  try {
    const result =
      task.kind === 'extract'
        ? await extractSource(p, (input as { sourceId: string }).sourceId, env.STAGING_DIR)
        : await exportLesson(p, task.id, input, {
            stagingDir: env.STAGING_DIR,
            origin: env.PUBLIC_WEB_ORIGIN,
          });
    data = { status: 'completed', result: result as Prisma.InputJsonValue };
  } catch (error) {
    data = {
      status: 'failed',
      error: taskError(
        error,
        task.kind === 'extract'
          ? 'This source could not be read. Try again, upload a file or paste notes.'
          : 'The file could not be created. Try again.',
      ),
    };
  }
  return withTenant(p.tenantId, (db) => db.learningTask.update({ where: { id: task.id }, data }));
}

/**
 * Saves a learning task. AI work also gets a queued row in the `jobs` table: Leo claims it through
 * jobs.php and posts the result, which settle.ts saves when the browser next asks.
 *
 * `workspace` is what Leo needs to do the work but cannot look up, because it has no database
 * access. It travels in the job payload, not in the task the browser polls.
 */
export async function enqueueLearningTask(
  env: ApiEnv,
  producer: JobProducer,
  p: AuthPrincipal,
  kind: string,
  input: unknown,
  prepare?: (db: TenantClient, taskId: string) => Promise<void>,
  workspace?: unknown,
) {
  const direct = DIRECT_KINDS.has(kind);
  const task = await withTenant(p.tenantId, async (db) => {
    await expireAbandonedTasks(db, p.userId);
    const [, running] = await Promise.all([
      assertDailyAllowance(db, env, p, kind),
      db.learningTask.count({
        where: {
          ownerId: p.userId,
          status: { in: ['queued', 'active', 'awaiting_approval'] },
          // A conversation turn or outline draft in flight is not a running build.
          kind: { notIn: [...ASSIST_KINDS] },
        },
      }),
    ]);
    if (running >= (kind === 'extract' ? 20 : 3))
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
        ...(direct ? { status: 'active' } : {}),
      },
    });
    if (direct) return t;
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
        payload: {
          tenantId: p.tenantId,
          taskId: id,
          ...(workspace ? { workspace } : {}),
        } as Prisma.InputJsonValue,
        maxAttempts: 2,
      },
    });
    return t;
  });
  if (direct) return runDirectTask(env, p, task, input);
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
