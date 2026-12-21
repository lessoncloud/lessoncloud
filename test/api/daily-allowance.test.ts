/**
 * Daily allowances: conversation turns and outline drafts have a pool of their own, so chatting
 * never uses up the day's lesson builds; work that never ran costs nothing; the refusal says which
 * allowance ran out and when it resets.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { withTenant } from '@/lib/db';
import type { AuthPrincipal } from '@/lib/types';
import type { ApiEnv } from '../../src/server/api/env';
import {
  assertDailyAllowance,
  usagePool,
  usedToday,
} from '../../src/server/api/modules/learning-hub/usage';
import { createTestApp, removeTestTenants, type TestApp } from './helpers';

let context: TestApp;
let user: { id: string; activeTenantId: string };
const env = {
  LEARNING_TEACHER_DAILY_JOBS: 3,
  LEARNING_LEARNER_DAILY_JOBS: 2,
  LEARNING_TEACHER_DAILY_ASSISTS: 5,
  LEARNING_LEARNER_DAILY_ASSISTS: 4,
} as ApiEnv;

beforeAll(async () => {
  context = await createTestApp();
  const response = await context.app.inject({
    method: 'POST',
    url: '/api/v1/auth/individuals',
    payload: {
      fullName: 'Test daily allowance',
      email: `allowance-${randomUUID()}@example.test`,
      password: 'DailyAllowance2026!',
      ageBand: '18+',
      persona: 'teacher',
    },
  });
  expect(response.statusCode).toBe(201);
  user = response.json().user;
});
afterAll(async () => {
  await removeTestTenants();
  await context?.close();
});

const teacher = () =>
  ({
    userId: user.id,
    tenantId: user.activeTenantId,
    permissions: ['learning:manage'],
  }) as unknown as AuthPrincipal;

const add = (kind: string, status = 'completed', count = 1, result?: object) =>
  withTenant(user.activeTenantId, (db) =>
    db.learningTask.createMany({
      data: Array.from({ length: count }, () => ({
        id: randomUUID(),
        tenantId: user.activeTenantId,
        ownerId: user.id,
        kind,
        status,
        input: {},
        ...(result ? { result } : {}),
      })),
    }),
  );

const check = (kind: string) =>
  withTenant(user.activeTenantId, (db) => assertDailyAllowance(db, env, teacher(), kind));

it('sorts work into the two pools', () => {
  expect(usagePool('lesson_turn')).toBe('assist');
  expect(usagePool('lesson_outline')).toBe('assist');
  expect(usagePool('studio_assist')).toBe('assist');
  expect(usagePool('agent_turn')).toBe('build');
  expect(usagePool('plan_generate')).toBe('build');
});

it('keeps builds available however much the teacher chats', async () => {
  await add('lesson_turn', 'completed', 4);
  await add('lesson_outline', 'completed', 1);
  await expect(check('agent_turn')).resolves.toBeUndefined();
  // The assistant pool itself is now used up, with a reason that names it.
  await expect(check('lesson_turn')).rejects.toThrow(/today’s 5 assistant replies.*00:00 UTC/);
});

it('stops builds at the build allowance, and work that never ran is free', async () => {
  await add('agent_turn', 'expired', 5);
  await expect(check('plan_generate')).resolves.toBeUndefined();
  await add('agent_turn', 'completed', 2);
  await add('plan_generate', 'failed', 1);
  await expect(check('agent_turn')).rejects.toThrow(/today’s 3 lesson builds/);
  const counts = await withTenant(user.activeTenantId, async (db) => ({
    build: await usedToday(db, user.id, 'build'),
    assist: await usedToday(db, user.id, 'assist'),
  }));
  expect(counts).toEqual({ build: 3, assist: 5 });
});

it('counts only today: the allowance resets at midnight UTC', async () => {
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  await expect(
    withTenant(user.activeTenantId, (db) =>
      assertDailyAllowance(db, env, teacher(), 'agent_turn', tomorrow),
    ),
  ).resolves.toBeUndefined();
});

it('counts a finished agent reply as conversation, and a running or building turn as a build', async () => {
  const counts = () =>
    withTenant(user.activeTenantId, async (db) => ({
      build: await usedToday(db, user.id, 'build'),
      assist: await usedToday(db, user.id, 'assist'),
    }));
  const before = await counts();
  await add('agent_turn', 'completed', 2, { action: 'respond', message: 'Hi' });
  expect(await counts()).toEqual({ build: before.build, assist: before.assist + 2 });
  await add('agent_turn', 'active', 1);
  await add('agent_turn', 'completed', 1, { action: 'create_lesson', planId: 'p' });
  await add('plan_generate', 'completed', 1);
  expect(await counts()).toEqual({ build: before.build + 3, assist: before.assist + 2 });
});
