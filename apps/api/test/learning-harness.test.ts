import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { withTenant } from '@void-space/db';
import { createTestApp, cookieHeader, login, DEMO, DEMO_TENANT_IDS, type TestApp } from './helpers';
let ctx: TestApp;
let author = '',
  other = '',
  owner = '';
const tenant = DEMO_TENANT_IDS.aurora;
const sourceIds: string[] = [],
  taskIds: string[] = [],
  collections: string[] = [];
const call = (
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  payload?: unknown,
  cookie = author,
) =>
  ctx.app.inject({
    method,
    url: '/api/v1' + path,
    headers: { cookie, ...(payload === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(payload === undefined ? {} : { payload: JSON.stringify(payload) }),
  });
beforeAll(async () => {
  ctx = await createTestApp();
  // Do not share the demo author's outstanding-task quota with other suites or local work.
  const email = `harness-${randomUUID()}@example.test`;
  await withTenant(tenant, async (db) => {
    const template = await db.user.findFirstOrThrow({
      where: { email: DEMO.users.auroraCreator },
      include: { roles: true },
    });
    const user = await db.user.create({
      data: {
        tenantId: tenant,
        email,
        fullName: 'Harness regression',
        passwordHash: template.passwordHash,
      },
    });
    owner = user.id;
    await db.userRole.createMany({
      data: template.roles.map(({ roleId }) => ({
        tenantId: tenant,
        userId: owner,
        roleId,
      })),
    });
  });
  author = cookieHeader((await login(ctx.app, email)).cookies, 'vs_access');
  other = cookieHeader((await login(ctx.app, DEMO.users.auroraAdmin)).cookies, 'vs_access');
  owner = (await call('GET', '/auth/me')).json().user.id;
});
afterAll(async () => {
  await withTenant(tenant, async (db) => {
    await db.learningSourceCollection.deleteMany({ where: { id: { in: collections } } });
    await db.learningAgentRun.deleteMany({ where: { id: { in: taskIds } } });
    await db.learningTask.deleteMany({ where: { id: { in: taskIds } } });
    await db.learningSource.deleteMany({ where: { id: { in: sourceIds } } });
    await db.user.delete({ where: { id: owner } });
  });
  await ctx?.close();
});
describe('private learning harness', () => {
  it('keeps folders separate by workspace and mirrors cross-workspace project filing', async () => {
    const title = `Scoped project ${randomUUID()}`;
    const lesson = (await call('POST', '/learning/folders', { title, kind: 'lesson' })).json()
      .folder;
    const source = (await call('POST', '/learning/folders', { title, kind: 'source' })).json()
      .folder;
    const model = (await call('POST', '/learning/folders', { title, kind: 'model' })).json().folder;
    expect(new Set([lesson.id, source.id, model.id]).size).toBe(3);
    for (const [kind, folder] of [
      ['lesson', lesson],
      ['source', source],
      ['model', model],
    ] as const) {
      const list = (await call('GET', `/learning/folders?kind=${kind}`)).json().folders;
      expect(
        list.filter((f: { title: string }) => f.title === title).map((f: { id: string }) => f.id),
      ).toEqual([folder.id]);
    }
    expect(
      (await call('PATCH', `/learning/folders/${source.id}`, { parentId: model.id })).statusCode,
    ).toBe(409);
    const note = (
      await call('POST', '/learning/sources', {
        title: 'Scoped note',
        text: 'A synthetic note with enough characters for the project.',
      })
    ).json().source;
    sourceIds.push(note.id);
    expect(
      (
        await call('POST', '/learning/folders/items', {
          kind: 'source',
          itemId: note.id,
          folderIds: [lesson.id],
        })
      ).statusCode,
    ).toBe(200);
    const list = (await call('GET', '/learning/folders?kind=source')).json().folders;
    expect(list.find((f: { id: string }) => f.id === source.id).items).toEqual(
      expect.arrayContaining([expect.objectContaining({ sourceId: note.id })]),
    );
  });
  it('keeps 3D assets separate from source learning materials', async () => {
    const ids = await withTenant(tenant, async (db) => {
      const doc = await db.learningSource.create({
        data: {
          tenantId: tenant,
          ownerId: owner,
          title: 'Separation document',
          mime: 'text/plain',
          passages: [],
        },
      });
      const model = await db.learningSource.create({
        data: {
          tenantId: tenant,
          ownerId: owner,
          title: 'Separation model',
          mime: 'model/gltf-binary',
          passages: [],
        },
      });
      return [doc.id, model.id];
    });
    sourceIds.push(...ids);
    const sources = (await call('GET', '/learning/materials?kind=source')).json().items;
    expect(sources.some((i: { id: string }) => i.id === ids[0])).toBe(true);
    expect(sources.some((i: { id: string }) => i.id === ids[1])).toBe(false);
    const models = (await call('GET', '/learning/materials?kind=model')).json().items;
    expect(models.some((i: { id: string }) => i.id === ids[1])).toBe(true);
    expect(models.some((i: { id: string }) => i.id === ids[0])).toBe(false);
  });
  it('browses nested folders, moves and adds files atomically, and removes folders without deleting files', async () => {
    const root = (
      await call('POST', '/learning/folders', {
        title: `Folder tree ${randomUUID()}`,
        kind: 'source',
      })
    ).json().folder;
    const child = (
      await call('POST', '/learning/folders', { title: 'Heart', parentId: root.id, kind: 'source' })
    ).json().folder;
    const created = [] as { id: string; title: string }[];
    for (const suffix of ['a', 'b']) {
      const source = (
        await call('POST', '/learning/sources', {
          title: `Folder evidence ${suffix} ${randomUUID()}`,
          text: 'A synthetic source with enough text for folder integration tests.',
        })
      ).json().source;
      sourceIds.push(source.id);
      created.push(source);
    }
    const items = created.map((source) => ({ kind: 'source', itemId: source.id }));
    const organize = (operation: string, folderIds: string[], chosen = items) =>
      call('POST', '/learning/folders/organize', { operation, folderIds, items: chosen });
    expect((await organize('move', [child.id])).statusCode).toBe(200);
    expect((await call('GET', `/learning/materials?folders=${child.id}`)).json()).toMatchObject({
      total: 2,
    });
    const concurrent = await Promise.all([
      organize('add', [root.id], [items[0]!]),
      organize('add', [child.id], [items[0]!]),
    ]);
    expect(concurrent.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(
      await withTenant(tenant, (db) =>
        db.learningFolderItem.count({ where: { sourceId: created[0]!.id } }),
      ),
    ).toBe(2);
    expect(
      (await call('GET', `/learning/materials?folders=${child.id},${root.id}`)).json().items,
    ).toHaveLength(2);
    expect(
      (await call('GET', `/learning/materials?folders=${child.id},${root.id}&page=99`)).json(),
    ).toMatchObject({ total: 2, items: [] });
    expect((await organize('move', [root.id], [items[0]!])).statusCode).toBe(200);
    expect((await call('GET', `/learning/materials?folders=${child.id}`)).json().total).toBe(1);
    expect(
      (await call('PATCH', `/learning/folders/${root.id}`, { parentId: child.id })).statusCode,
    ).toBe(409);
    expect(
      (await call('GET', `/learning/materials?folders=${child.id}`, undefined, other)).statusCode,
    ).toBe(404);
    expect(
      (await organize('move', [root.id], [items[1]!, { kind: 'source', itemId: randomUUID() }]))
        .statusCode,
    ).toBe(404);
    expect((await call('GET', `/learning/materials?folders=${child.id}`)).json().total).toBe(1);
    expect(
      (await call('DELETE', `/learning/folders/${root.id}`, undefined, other)).statusCode,
    ).toBe(404);
    expect((await call('DELETE', `/learning/folders/${root.id}`)).statusCode).toBe(200);
    const folders = (await call('GET', '/learning/folders')).json().folders;
    expect(folders.find((f: { id: string }) => f.id === child.id).parentId).toBeNull();
    expect(
      (
        await call(
          'GET',
          `/learning/materials?unfiled=true&q=${encodeURIComponent(created[0]!.title)}`,
        )
      ).json().items[0].id,
    ).toBe(created[0]!.id);
    expect((await call('DELETE', `/learning/folders/${child.id}`)).statusCode).toBe(200);
    expect(
      await withTenant(tenant, (db) =>
        db.learningSource.count({ where: { id: { in: created.map((s) => s.id) } } }),
      ),
    ).toBe(2);
  });
  it('persists explicit mode instructions even when the submitted mode differs', async () => {
    const thread = (
      await call('POST', '/learning/agent/threads', { title: 'Mode instructions' })
    ).json().thread;
    try {
      const payload = {
        eventKey: randomUUID(),
        revision: thread.revision,
        message: 'Switch to plan mode and plan a lesson about the heart',
        mode: 'act',
        visualPreference: 'none',
      };
      const response = await call('POST', `/learning/agent/threads/${thread.id}/messages`, payload);
      expect(response.statusCode, response.body).toBe(202);
      expect(response.json().mode).toBe('plan');
      const id = response.json().taskId;
      taskIds.push(id);
      const task = await withTenant(tenant, (db) =>
        db.learningTask.findUniqueOrThrow({ where: { id } }),
      );
      expect(task.input).toMatchObject({ context: { mode: 'plan' } });
      expect(
        (
          await call('POST', `/learning/agent/threads/${thread.id}/messages`, {
            ...payload,
            mode: 'plan',
          })
        ).json(),
      ).toMatchObject({ mode: 'plan', duplicate: true });
      await call('POST', `/learning/agent/runs/${id}/cancel`);
    } finally {
      await withTenant(tenant, (db) => db.learningThread.delete({ where: { id: thread.id } }));
    }
  });
  it('organizes materials in multiple private folders and rejects foreign references atomically', async () => {
    const first = (
      await call('POST', '/learning/folders', { title: 'Human anatomy', kind: 'source' })
    ).json().folder;
    const second = (
      await call('POST', '/learning/folders', { title: 'Biology', kind: 'source' })
    ).json().folder;
    expect(
      (await call('POST', '/learning/folders', { title: 'human anatomy', kind: 'source' })).json()
        .folder.id,
    ).toBe(first.id);
    const source = (
      await call('POST', '/learning/sources', {
        title: 'Heart notes',
        text: 'The heart has four chambers and valves directing blood flow.',
      })
    ).json().source;
    sourceIds.push(source.id);
    const save = (folderIds: string[], cookie = author) =>
      call(
        'POST',
        '/learning/folders/items',
        { kind: 'source', itemId: source.id, folderIds },
        cookie,
      );
    expect((await save([first.id, second.id])).statusCode).toBe(200);
    const listing = (await call('GET', '/learning/folders')).json().folders;
    expect(
      listing.filter((f: { items: { sourceId: string }[] }) =>
        f.items.some((i) => i.sourceId === source.id),
      ),
    ).toHaveLength(2);
    expect((await save([first.id], other)).statusCode).toBe(404);
    expect((await save([randomUUID()])).statusCode).toBe(404);
    const foreign = (
      await call('POST', '/learning/folders', { title: `Other owner ${randomUUID()}` }, other)
    ).json().folder;
    try {
      expect((await save([foreign.id])).statusCode).toBe(404);
    } finally {
      await withTenant(tenant, (db) => db.learningFolder.delete({ where: { id: foreign.id } }));
    }
    expect(
      await withTenant(tenant, (db) =>
        db.learningFolderItem.count({ where: { sourceId: source.id } }),
      ),
    ).toBe(2);
    expect(
      (await call('PATCH', `/learning/folders/${first.id}`, { title: 'Cardiology' }, other))
        .statusCode,
    ).toBe(404);
    expect(
      (await call('GET', '/learning/folders', undefined, other))
        .json()
        .folders.some((f: { id: string }) => f.id === first.id),
    ).toBe(false);
    expect((await save([second.id])).statusCode).toBe(200);
    expect(
      await withTenant(tenant, (db) =>
        db.learningFolderItem.count({ where: { sourceId: source.id } }),
      ),
    ).toBe(1);
  });
  it('replays more than one event page over SSE and keeps disconnect separate from cancellation', async () => {
    const completed = randomUUID(),
      active = randomUUID();
    taskIds.push(completed, active);
    await withTenant(tenant, async (db) => {
      for (const id of [completed, active]) {
        await db.learningTask.create({
          data: {
            id,
            tenantId: tenant,
            ownerId: owner,
            kind: 'agent_turn',
            input: {},
            status: id === completed ? 'completed' : 'active',
          },
        });
        await db.learningAgentRun.create({
          data: { id, tenantId: tenant, ownerId: owner, engine: 'bullmq' },
        });
      }
      await db.learningAgentEvent.createMany({
        data: Array.from({ length: 205 }, (_, index) => ({
          tenantId: tenant,
          runId: completed,
          payload: { type: 'text-delta', attemptId: 'replay', delta: String(index) },
        })),
      });
    });
    const origin = await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const path = (id: string) => `${origin}/api/v1/learning/agent/runs/${id}/events`;
    const response = await fetch(path(completed), {
      headers: { cookie: author, accept: 'text/event-stream' },
      signal: AbortSignal.timeout(5000),
    });
    expect(response.headers.get('cache-control')).toContain('no-transform');
    const text = await response.text();
    expect((text.match(/data: .*text-delta/g) ?? []).length).toBe(205);
    expect(text.indexOf('"delta":"204"')).toBeLessThan(text.indexOf('event: terminal'));
    const ids = [...text.matchAll(/^id: (\d+)/gm)].map((match) => Number(match[1]));
    const resumed = await fetch(path(completed), {
      headers: { cookie: author, accept: 'text/event-stream', 'last-event-id': String(ids[199]) },
      signal: AbortSignal.timeout(5000),
    });
    expect(((await resumed.text()).match(/data: .*text-delta/g) ?? []).length).toBe(5);
    expect(
      (await fetch(path(completed), { headers: { cookie: other, accept: 'text/event-stream' } }))
        .status,
    ).toBe(404);
    const controller = new AbortController();
    const live = await fetch(path(active), {
      headers: { cookie: author, accept: 'text/event-stream' },
      signal: controller.signal,
    });
    const first = await live.body!.getReader().read();
    expect(new TextDecoder().decode(first.value)).toContain(': connected');
    controller.abort();
    expect(
      await withTenant(
        tenant,
        async (db) => (await db.learningTask.findUniqueOrThrow({ where: { id: active } })).status,
      ),
    ).toBe('active');
    await call('POST', `/learning/agent/runs/${active}/cancel`);
  });
  it('advertises image unavailability and refuses new image jobs while paused', async () => {
    const enabled = ctx.env.AI_IMAGE_ENABLED;
    ctx.env.AI_IMAGE_ENABLED = false;
    try {
      expect((await call('GET', '/learning/agent/activity')).json().imageAvailable).toBe(false);
      const result = await call('POST', '/learning/agent/images', { prompt: 'Synthetic cube' });
      expect(result.statusCode).toBe(409);
      expect(result.json().code).toBe('IMAGE_GENERATION_PAUSED');
    } finally {
      ctx.env.AI_IMAGE_ENABLED = enabled;
    }
  });
  it('keeps source collections owner-only, validates references and checks revisions', async () => {
    const source = (
      await call('POST', '/learning/sources', {
        title: 'Harness reference',
        text: 'The sphere has a continuous curved surface used for synthetic learning tests.',
      })
    ).json().source;
    sourceIds.push(source.id);
    const created = await call('POST', '/learning/source-collections', {
      title: 'Sphere study',
      sourceIds: [source.id],
    });
    expect(created.statusCode, created.body).toBe(201);
    const collection = created.json().collection;
    collections.push(collection.id);
    expect(
      (await call('GET', '/learning/source-collections', undefined, other))
        .json()
        .collections.some((c: { id: string }) => c.id === collection.id),
    ).toBe(false);
    expect(
      (
        await call(
          'POST',
          '/learning/source-collections',
          { title: 'Forbidden source', sourceIds: [source.id] },
          other,
        )
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await call('PATCH', `/learning/source-collections/${collection.id}`, {
          title: 'Updated sphere study',
          sourceIds: [source.id],
          revision: 0,
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await call('PATCH', `/learning/source-collections/${collection.id}`, {
          title: 'Stale overwrite',
          sourceIds: [source.id],
          revision: 0,
        })
      ).statusCode,
    ).toBe(409);
  });
  it('cancels a run idempotently and replays only owner-visible events', async () => {
    const id = randomUUID();
    taskIds.push(id);
    await withTenant(tenant, async (db) => {
      await db.learningTask.create({
        data: { id, tenantId: tenant, ownerId: owner, kind: 'agent_turn', input: {} },
      });
      await db.learningAgentRun.create({
        data: { id, tenantId: tenant, ownerId: owner, engine: 'inngest' },
      });
      await db.learningAgentEvent.create({
        data: {
          tenantId: tenant,
          runId: id,
          payload: { type: 'step', label: 'Reading synthetic notes' },
        },
      });
    });
    expect(
      (await call('POST', `/learning/agent/runs/${id}/cancel`, undefined, other)).statusCode,
    ).toBe(404);
    const events = await call('GET', `/learning/agent/runs/${id}/events`);
    expect(events.statusCode).toBe(200);
    const cursor = events.json().nextCursor;
    expect((await call('POST', `/learning/agent/runs/${id}/cancel`)).json().status).toBe(
      'cancelled',
    );
    expect((await call('POST', `/learning/agent/runs/${id}/cancel`)).json().status).toBe(
      'cancelled',
    );
    const replay = (await call('GET', `/learning/agent/runs/${id}/events?after=${cursor}`)).json();
    expect(replay.events).toHaveLength(1);
    expect(replay.events[0].payload.type).toBe('cancelled');
    expect(
      (await call('GET', `/learning/agent/runs/${id}/events`, undefined, other)).statusCode,
    ).toBe(404);
  });
  it('records annotation revisions and rejects invalid citations and stale edits', async () => {
    const source = await withTenant(tenant, (db) =>
      db.learningSource.create({
        data: {
          tenantId: tenant,
          ownerId: owner,
          title: 'Synthetic sphere',
          mime: 'model/gltf-binary',
          passages: [],
          metadata: {
            revision: 0,
            parts: [{ key: 'mesh-0', name: 'Sphere' }],
            labels: [],
            labelsReviewed: false,
          },
        },
      }),
    );
    sourceIds.push(source.id);
    const label = {
      id: 'surface',
      label: 'Surface',
      explanation: 'A continuous curved surface.',
      meshKey: 'mesh-0',
      position: [0.1, 0.2, 0.3],
      function: 'Encloses a volume',
      relationships: 'Outer boundary',
      sourceRefs: [],
    };
    const first = await call('PATCH', `/learning/library/${source.id}/labels`, {
      revision: 0,
      reviewed: false,
      labels: [label],
    });
    expect(first.statusCode, first.body).toBe(200);
    expect(
      (
        await call('PATCH', `/learning/library/${source.id}/labels`, {
          revision: 0,
          reviewed: false,
          labels: [label],
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await call('PATCH', `/learning/library/${source.id}/labels`, {
          revision: 1,
          reviewed: false,
          labels: [{ ...label, sourceRefs: [{ sourceId: randomUUID(), passageId: 'invented' }] }],
        })
      ).statusCode,
    ).toBe(400);
    const history = (
      await call('GET', `/learning/library/${source.id}/annotations/history`)
    ).json();
    expect(history.revisions.map((r: { revision: number }) => r.revision)).toEqual([1, 0]);
    expect(
      (await call('GET', `/learning/library/${source.id}/annotations/history`, undefined, other))
        .statusCode,
    ).toBe(404);
  });
});
it('prepares v2 image approval before queueing and refuses another owner or tenant admin', async () => {
  const { vi } = await import('vitest');
  vi.stubEnv('LEARNING_HARNESS_VERSION', '2');
  const enabled = ctx.env.AI_IMAGE_ENABLED;
  ctx.env.AI_IMAGE_ENABLED = true;
  try {
    const response = await call('POST', '/learning/agent/images', {
      prompt: 'A simple blue cube illustration',
    });
    expect(response.statusCode, response.body).toBe(202);
    const task = response.json().task;
    taskIds.push(task.id);
    expect(task.status).toBe('awaiting_approval');
    const run = (await call('GET', `/learning/agent/runs/${task.id}`)).json();
    expect(run.workflowVersion).toBe(2);
    const step = run.steps[0];
    expect(
      (await call('GET', `/learning/agent/runs/${task.id}`, undefined, other)).statusCode,
    ).toBe(404);
    const decision = {
      decision: 'approve',
      revision: step.revision,
      manifestHash: step.manifestHash,
      requestKey: randomUUID(),
    };
    expect(
      (
        await call(
          'POST',
          `/learning/agent/runs/${task.id}/steps/${step.id}/approval`,
          decision,
          other,
        )
      ).statusCode,
    ).toBe(409);
    const accepted = await call(
      'POST',
      `/learning/agent/runs/${task.id}/steps/${step.id}/approval`,
      decision,
    );
    expect(accepted.statusCode, accepted.body).toBe(200);
    expect(
      (
        await call('POST', `/learning/agent/runs/${task.id}/steps/${step.id}/approval`, decision)
      ).json().duplicate,
    ).toBe(true);
    expect(
      await withTenant(tenant, (db) => db.harnessOutbox.count({ where: { runId: task.id } })),
    ).toBe(1);
    expect((await call('POST', `/learning/agent/runs/${task.id}/cancel`)).statusCode).toBe(200);
    expect((await call('GET', '/platform/harness')).statusCode).toBe(403);
  } finally {
    ctx.env.AI_IMAGE_ENABLED = enabled;
    vi.unstubAllEnvs();
  }
});
it('persists Plan and Act choices and refuses a plan from a different owner', async () => {
  const threads: string[] = [];
  try {
    const thread = (
      await call('POST', '/learning/agent/threads', { title: 'Workflow mode verification' })
    ).json().thread;
    threads.push(thread.id);
    const foreignOwner = (await call('GET', '/auth/me', undefined, other)).json().user.id,
      foreignTaskId = randomUUID();
    taskIds.push(foreignTaskId);
    await withTenant(tenant, (db) =>
      db.learningTask.create({
        data: {
          id: foreignTaskId,
          tenantId: tenant,
          ownerId: foreignOwner,
          kind: 'agent_turn',
          status: 'completed',
          input: { threadId: thread.id },
          result: {
            planning: true,
            proposal: {
              message: 'Proposed circuits lesson',
              action: 'create_lesson',
              topic: 'Circuits',
            },
          },
        },
      }),
    );
    const missing = await call('POST', `/learning/agent/threads/${thread.id}/messages`, {
      eventKey: randomUUID(),
      revision: thread.revision,
      message: 'Create a reviewed lesson',
      mode: 'act',
      visualPreference: 'none',
      approvedPlanTaskId: foreignTaskId,
    });
    expect(missing.statusCode).toBe(404);
    const planned = await call('POST', `/learning/agent/threads/${thread.id}/messages`, {
      eventKey: randomUUID(),
      revision: thread.revision,
      message: 'Plan a lesson about circuits',
      mode: 'plan',
      visualPreference: 'ask',
      illustrations: 'auto',
    });
    expect(planned.statusCode, planned.body).toBe(202);
    taskIds.push(planned.json().taskId);
    const task = await withTenant(tenant, (db) =>
      db.learningTask.findUniqueOrThrow({ where: { id: planned.json().taskId } }),
    );
    expect(
      (task.input as { context: { mode: string; visualPreference: string } }).context,
    ).toMatchObject({ mode: 'plan', visualPreference: 'ask' });
  } finally {
    await withTenant(tenant, (db) =>
      db.learningThread.deleteMany({ where: { id: { in: threads } } }),
    );
  }
});
