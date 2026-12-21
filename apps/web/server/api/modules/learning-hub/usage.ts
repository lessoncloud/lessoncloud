/**
 * Daily allowances for AI work.
 *
 * Two pools, so a conversation can never use up the day's lesson builds:
 * - builds: lesson generation, revisions, illustrations, agent runs (the expensive work);
 * - assists: one conversational turn, an outline draft, an annotation suggestion (small, inline,
 *   each a proposal the person reviews).
 *
 * An agent-chat turn is a build while it runs (it may create a lesson); once it has finished as a
 * plain reply it was conversation, and counts as an assist. Work that never ran (expired after its
 * worker vanished, or turned away because another step of the same person was still running) does
 * not count against either pool.
 */
import { Prisma, type TenantClient } from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';

import type { ApiEnv } from '../../env';
import { ConflictError } from '../../lib/errors';
import { isTeacher } from './access';

/** Inline, conversational kinds. Everything else is a build. */
export const ASSIST_KINDS = ['lesson_turn', 'lesson_outline', 'studio_assist'] as const;

/** Task statuses that mean the work never ran, so it costs nothing. */
export const UNCOUNTED_STATUSES = ['expired'] as const;

export type UsagePool = 'build' | 'assist';

export const usagePool = (kind: string): UsagePool =>
  (ASSIST_KINDS as readonly string[]).includes(kind) ? 'assist' : 'build';

export function dailyAllowance(env: ApiEnv, p: AuthPrincipal, pool: UsagePool): number {
  const teacher = isTeacher(p);
  if (pool === 'assist')
    return teacher ? env.LEARNING_TEACHER_DAILY_ASSISTS : env.LEARNING_LEARNER_DAILY_ASSISTS;
  return teacher ? env.LEARNING_TEACHER_DAILY_JOBS : env.LEARNING_LEARNER_DAILY_JOBS;
}

/** Midnight UTC today: the allowances reset then. */
export function startOfUsageDay(now = new Date()): Date {
  const day = new Date(now);
  day.setUTCHours(0, 0, 0, 0);
  return day;
}

export async function usedToday(
  db: TenantClient,
  ownerId: string,
  pool: UsagePool,
  now = new Date(),
): Promise<number> {
  // An agent turn that finished as a plain reply is conversation, not a build. COALESCE keeps the
  // test null-safe: a turn with no result yet (or no action in it) stays a build.
  const reply = Prisma.sql`(kind = 'agent_turn' AND status = 'completed'
    AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(result, '$.action')), '') = 'respond')`;
  const assist = Prisma.join([...ASSIST_KINDS]);
  const [row] = await db.$queryRaw<{ count: bigint }[]>`
    SELECT count(*) AS count FROM learning_tasks
    WHERE owner_id = ${ownerId}
      AND created_at >= ${startOfUsageDay(now)}
      AND status NOT IN (${Prisma.join([...UNCOUNTED_STATUSES])})
      AND ${
        pool === 'assist'
          ? Prisma.sql`(kind IN (${assist}) OR ${reply})`
          : Prisma.sql`(kind NOT IN (${assist}) AND NOT ${reply})`
      }`;
  return Number(row?.count ?? 0);
}

/** Throws a plain-language 409 when today's allowance for this kind of work is used up. */
export async function assertDailyAllowance(
  db: TenantClient,
  env: ApiEnv,
  p: AuthPrincipal,
  kind: string,
  now = new Date(),
): Promise<void> {
  const pool = usagePool(kind);
  const limit = dailyAllowance(env, p, pool);
  if ((await usedToday(db, p.userId, pool, now)) < limit) return;
  throw new ConflictError(
    pool === 'assist'
      ? `You’ve used today’s ${limit} assistant replies. They reset at 00:00 UTC (05:30 IST). Your lessons, outlines and editing still work.`
      : `You’ve used today’s ${limit} lesson builds. They reset at 00:00 UTC (05:30 IST). You can still plan outlines, edit and teach.`,
  );
}
