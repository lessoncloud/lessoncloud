/**
 * Work whose worker vanished must not hold a teacher's running slots for ever: abandoned tasks are
 * expired before the three-at-a-time limit is counted, while live work and open approvals stay.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { withTenant } from '@/lib/db';
import { expireAbandonedTasks } from '../../src/server/api/modules/learning-hub/tasks';
import { createTestApp, removeTestTenants, type TestApp } from './helpers';

let context: TestApp;
beforeAll(async () => {
  context = await createTestApp();
});
afterAll(async () => {
  await removeTestTenants();
  await context?.close();
});

it('expires abandoned work and keeps what is still live', async () => {
  const response = await context.app.inject({
    method: 'POST',
    url: '/api/v1/auth/individuals',
    payload: {
      fullName: 'Test abandoned tasks',
      email: `abandoned-${randomUUID()}@example.test`,
      password: 'AbandonedTasks2026!',
      ageBand: '18+',
      persona: 'teacher',
    },
  });
  expect(response.statusCode).toBe(201);
  const user = response.json().user as { id: string; activeTenantId: string };
  const tenantId = user.activeTenantId;
  const ids = {
    staleQueued: randomUUID(),
    staleActive: randomUUID(),
    staleApproval: randomUUID(),
    freshQueued: randomUUID(),
    freshApproval: randomUUID(),
  };
  const statuses: Record<keyof typeof ids, string> = {
    staleQueued: 'queued',
    staleActive: 'active',
    staleApproval: 'awaiting_approval',
    freshQueued: 'queued',
    freshApproval: 'awaiting_approval',
  };
  await withTenant(tenantId, async (db) => {
    for (const [name, id] of Object.entries(ids))
      await db.learningTask.create({
        data: {
          id,
          tenantId,
          ownerId: user.id,
          kind: 'plan_generate',
          status: statuses[name as keyof typeof ids],
          input: {},
        },
      });
    // Orphaned on 5 December, as the demo account's were.
    await db.$executeRaw`UPDATE learning_tasks SET updated_at = '2026-12-05T10:00:00Z'
      WHERE id IN (${ids.staleQueued}::uuid, ${ids.staleActive}::uuid, ${ids.staleApproval}::uuid)`;
    // An approval asked for two hours ago is still inside its 24-hour window.
    await db.$executeRaw`UPDATE learning_tasks SET updated_at = now() - interval '2 hours'
      WHERE id = ${ids.freshApproval}::uuid`;
  });

  const expired = await withTenant(tenantId, (db) => expireAbandonedTasks(db, user.id));
  expect(expired).toBe(3);

  const rows = await withTenant(tenantId, (db) =>
    db.learningTask.findMany({
      where: { id: { in: Object.values(ids) } },
      select: { id: true, status: true, error: true },
    }),
  );
  const status = (id: string) => rows.find((r) => r.id === id)?.status;
  expect(status(ids.staleQueued)).toBe('expired');
  expect(status(ids.staleActive)).toBe('expired');
  expect(status(ids.staleApproval)).toBe('expired');
  expect(status(ids.freshQueued)).toBe('queued');
  expect(status(ids.freshApproval)).toBe('awaiting_approval');
  expect(rows.find((r) => r.id === ids.staleQueued)?.error).toMatch(/Start it again/);
});
