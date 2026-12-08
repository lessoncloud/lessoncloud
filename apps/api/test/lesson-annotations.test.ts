import { beforeAll, afterAll, it, expect } from 'vitest';
import { withTenant } from '@void-space/db';
import { createTestApp, cookieHeader, login, DEMO, DEMO_TENANT_IDS, type TestApp } from './helpers';
let ctx: TestApp,
  author = '',
  other = '',
  planId = '';
const taskIds: string[] = [];
const call = (method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown, cookie = author) =>
  ctx.app.inject({
    method,
    url: '/api/v1' + path,
    headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { payload: JSON.stringify(body) } : {}),
  });
beforeAll(async () => {
  ctx = await createTestApp();
  author = cookieHeader((await login(ctx.app, DEMO.users.auroraCreator)).cookies, 'vs_access');
  other = cookieHeader((await login(ctx.app, DEMO.users.auroraAdmin)).cookies, 'vs_access');
});
afterAll(async () => {
  await withTenant(DEMO_TENANT_IDS.aurora, async (db) => {
    await db.learningTask.deleteMany({ where: { id: { in: taskIds } } });
    if (planId) await db.lessonPlan.deleteMany({ where: { id: planId } });
  });
  await ctx.close();
});
it('retires the old lesson annotation endpoint while preserving existing lesson pins', async () => {
  const created = await call('POST', '/learning/lesson-plans/examples/geometry', {});
  expect(created.statusCode).toBe(201);
  const plan = created.json().plan;
  planId = plan.id;
  const input = {
    revision: 0,
    sectionId: plan.definition.sections.find(
      (s: { activity?: { scene: { kind: string } } }) => s.activity?.scene.kind === 'model',
    ).id,
    instruction: 'Generate old annotation pins',
  };
  expect(
    (await call('POST', `/learning/lesson-plans/${planId}/annotations`, input, other)).statusCode,
  ).toBe(404);
  const result = await call('POST', `/learning/lesson-plans/${planId}/annotations`, input);
  expect(result.statusCode).toBe(410);
  expect(result.json().code).toBe('ANNOTATION_EDITOR_RETIRED');
  expect((await call('GET', `/learning/lesson-plans/${planId}`)).json().plan.definition).toEqual(
    plan.definition,
  );
  expect(result.json().task).toBeUndefined();
});
