/**
 * Governed inline generation for short, side-effect-free AI turns (studio assistant, lesson
 * outline). Harness v2 allows generation only inside a governed scope, so each turn becomes a
 * small inline run: it counts toward the member's daily assistant allowance (a pool separate from
 * lesson builds, see learning-hub/usage.ts), uses the tenant's
 * approved provider policy and token budget, and leaves an auditable task row. It runs in planning
 * mode — no step approval — because the output is only a proposal the person reviews and accepts.
 */
import { randomUUID } from 'node:crypto';

import { withGenerationScope } from '@/lib/ai/governance';
import {
  ensureHarnessRun,
  harnessV2Enabled,
  HarnessConflict,
  withTenant,
  type Prisma,
} from '@/lib/db';
import type { AuthPrincipal } from '@/lib/types';
import { harnessScope } from '@/server/jobs/learning/harness';

import type { ApiEnv } from '../../env';
import { ConflictError } from '../../lib/errors';
import { assertDailyAllowance } from '../learning-hub/usage';

export async function runGovernedInline<T>(
  env: ApiEnv,
  p: AuthPrincipal,
  kind: string,
  summary: Prisma.InputJsonValue,
  execute: () => Promise<T>,
  describe: (result: T) => Prisma.InputJsonValue,
): Promise<T> {
  if (!harnessV2Enabled()) return execute();
  const id = randomUUID();
  await withTenant(p.tenantId, async (db) => {
    await assertDailyAllowance(db, env, p, kind);
    await db.learningTask.create({
      data: { id, tenantId: p.tenantId, ownerId: p.userId, kind, status: 'active', input: summary },
    });
    await ensureHarnessRun(db, p.tenantId, p.userId, id, 'inline');
  });
  const settle = (
    status: 'completed' | 'failed' | 'expired',
    result?: Prisma.InputJsonValue,
    error?: string,
  ) =>
    withTenant(p.tenantId, (db) =>
      db.learningTask.update({
        where: { id },
        data: { status, ...(result ? { result } : {}), ...(error ? { error } : {}) },
      }),
    ).catch(() => undefined);
  try {
    const scope = await harnessScope(p.tenantId, p.userId, id, null);
    const result = await withGenerationScope(scope, execute);
    await settle('completed', describe(result));
    return result;
  } catch (error) {
    // Turned away before running (another step of this person's held the slot): it cost nothing,
    // so it is recorded as expired and does not count against the day's allowance.
    const paused = (error as Error).name === 'HarnessPause';
    await settle(
      paused ? 'expired' : 'failed',
      undefined,
      (error as Error).message?.slice(0, 2000),
    );
    if (error instanceof HarnessConflict) throw new ConflictError(error.message);
    // The harness queues when this person already has a step running (or capacity is full). An
    // inline request cannot wait in a queue, so say so plainly instead of failing with a 500.
    if ((error as Error).name === 'HarnessPause')
      throw new ConflictError('Another step of yours is still running. Try again in a moment.');
    throw error;
  }
}
