import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, it, expect } from 'vitest';
import { withTenant } from '@void-space/db';
import { createTestApp, cookieHeader, login, DEMO, DEMO_TENANT_IDS, type TestApp } from './helpers';
const document = JSON.parse(
  readFileSync(new URL('../../../test-fixtures/annotation-studio.json', import.meta.url), 'utf8'),
);
let ctx: TestApp,
  author = '',
  other = '',
  id = '',
  owner = '',
  planId = '';
const call = (
  method: 'GET' | 'PUT' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
  cookie = author,
) =>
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
  owner = (await call('GET', '/auth/me')).json().user.id;
  id = (
    await withTenant(DEMO_TENANT_IDS.aurora, (db) =>
      db.learningSource.create({
        data: {
          tenantId: DEMO_TENANT_IDS.aurora,
          ownerId: owner,
          title: 'Studio integration fixture',
          mime: 'model/gltf-binary',
          status: 'ready',
          passages: [],
          metadata: { provenance: { author: 'Preserved author' }, revision: 7 },
        },
      }),
    )
  ).id;
});
afterAll(async () => {
  if (planId)
    await withTenant(DEMO_TENANT_IDS.aurora, (db) =>
      db.lessonPlan.delete({ where: { id: planId } }),
    );
  if (id)
    await withTenant(DEMO_TENANT_IDS.aurora, (db) => db.learningSource.delete({ where: { id } }));
  await ctx?.close();
});
it('persists private studio content with optimistic concurrency and preserves model metadata', async () => {
  expect((await call('GET', `/learning/library/${id}/studio`, undefined, other)).statusCode).toBe(
    404,
  );
  const result = await call('PUT', `/learning/library/${id}/studio`, { revision: 0, document });
  expect(result.statusCode, result.body).toBe(200);
  expect(result.json().revision).toBe(1);
  expect(
    (await call('PUT', `/learning/library/${id}/studio`, { revision: 0, document })).statusCode,
  ).toBe(409);
  expect(
    (await call('GET', `/learning/library/${id}/studio`)).json().document.annotations[0]
      .visual_effect,
  ).toBe('pulse');
  const models = (await call('GET', '/learning/library')).json().models;
  const model = models.find((m: { id: string }) => m.id === id);
  expect(model.metadata.provenance.author).toBe('Preserved author');
  expect(model.metadata.revision).toBe(7);
  expect(model.metadata.annotationStudio).toBeUndefined();
});
it('rejects invalid mappings and denies another owner from overwriting studio state', async () => {
  expect(
    (await call('PUT', `/learning/library/${id}/studio`, { revision: 1, document }, other))
      .statusCode,
  ).toBe(404);
  expect(
    (
      await call('PUT', `/learning/library/${id}/studio`, {
        revision: 1,
        document: { ...document, annotations: [] },
      })
    ).statusCode,
  ).toBe(400);
  expect((await call('GET', `/learning/library/${id}/studio`)).json().revision).toBe(1);
});

it('pins annotation content into an immutable study snapshot', async () => {
  const created = await call('POST', '/learning/lesson-plans/examples/geometry', {});
  expect(created.statusCode).toBe(201);
  const plan = created.json().plan;
  planId = plan.id;
  const section = plan.definition.sections[0];
  section.visual = { kind: 'private', sourceId: id, title: 'Studio model' };
  section.annotationStudio = document;
  const saved = await call('PATCH', `/learning/lesson-plans/${planId}`, {
    revision: 0,
    definition: plan.definition,
  });
  expect(saved.statusCode, saved.body).toBe(200);
  const snapshot = await call('POST', `/learning/lesson-plans/${planId}/study`, {});
  expect(snapshot.statusCode, snapshot.body).toBe(201);
  section.annotationStudio = structuredClone(document);
  section.annotationStudio.annotations[0].label = 'Edited later';
  expect(
    (
      await call('PATCH', `/learning/lesson-plans/${planId}`, {
        revision: 1,
        definition: plan.definition,
      })
    ).statusCode,
  ).toBe(200);
  const release = snapshot.json().release;
  const playback = await call(
    'GET',
    `/learning/lesson-plans/releases/${release.id}?tenant=${release.tenantId}`,
  );
  expect(playback.statusCode, playback.body).toBe(200);
  expect(playback.json().release.definition.sections[0].annotationStudio.annotations[0].label).toBe(
    'Cylinder',
  );
});

it('serves a stored studio preview only to the model owner', async () => {
  const preview = { ...document, thumbnail: 'data:image/jpeg;base64,/9j/2Q==' };
  expect(
    (await call('PUT', `/learning/library/${id}/studio`, { revision: 1, document: preview }))
      .statusCode,
  ).toBe(200);
  const thumbnail = await call('GET', `/learning/library/${id}/thumbnail`);
  expect(thumbnail.statusCode).toBe(200);
  expect(thumbnail.headers['content-type']).toContain('image/jpeg');
  expect(
    (await call('GET', `/learning/library/${id}/thumbnail`, undefined, other)).statusCode,
  ).toBe(404);
});
