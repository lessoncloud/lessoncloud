import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as models from './model-browser-cache';

const origin = 'https://lessoncloud.app';
const id = '0b6f2a52-6f0e-4f53-9d0c-1d2c3b4a5f60';

test('only our own model addresses are kept, and a model is kept once', () => {
  const key = models.modelKey(`/api/v1/learning/library/${id}/file`, origin);
  assert.equal(models.modelKey(`/api/v1/learning/library/other-simulation/file?part=${id}`, origin), key);
  assert.ok(models.modelKey('/api/v1/learning/shared-models/abc/file', origin));
  assert.equal(models.modelKey('https://storage.example.com/x.glb?X-Amz-Signature=1', origin), null);
  assert.equal(models.modelKey('blob:https://lessoncloud.app/1', origin), null);
});

test('people are reminded once above their limit, and again only after a week', () => {
  const mb = 1024 * 1024, day = 86_400_000;
  assert.deepEqual(models.reminder(300 * mb, 300, null, 5), { remind: false, toldAt: null });
  assert.deepEqual(models.reminder(301 * mb, 300, null, 5), { remind: true, toldAt: 5 });
  assert.equal(models.reminder(400 * mb, 300, 5, 5 + day).remind, false);
  assert.equal(models.reminder(400 * mb, 300, 5, 5 + 7 * day).remind, true);
  assert.equal(models.reminder(9000 * mb, null, null, 5).remind, false);
  // Cleared: the next time it fills up counts as new.
  assert.equal(models.reminder(0, 300, 5, 6).toldAt, null);
});

test('a kept model is opened without a download, only while the person may see it', async (t) => {
  const stores = new Map<string, Map<string, Response>>();
  const fake = {
    open: async (name: string) => {
      const store = stores.get(name) ?? stores.set(name, new Map()).get(name)!;
      return {
        match: async (key: string) => store.get(key)?.clone(),
        put: async (key: string, value: Response) => void store.set(key, value),
        delete: async (key: string) => store.delete(key),
        keys: async () => [...store.keys()],
      };
    },
    has: async (name: string) => stores.has(name),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const before = { window: Reflect.get(globalThis, 'window'), caches: Reflect.get(globalThis, 'caches') };
  Object.assign(globalThis, { window: Object.assign(new EventTarget(), { location: { origin } }), caches: fake });
  t.after(() => Object.assign(globalThis, before));
  const url = `/api/v1/learning/library/${id}/file`;
  const calls: string[] = [];
  let access = 200;
  let body = 'glTF model';
  t.mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
    calls.push(init?.method ?? 'GET');
    return init?.method === 'HEAD' ? new Response(null, { status: access }) : new Response(body, { status: access < 400 ? 200 : access });
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

  await models.openModel(url);
  await settle();
  assert.equal(stores.size, 0, 'nothing is kept for a visitor');

  models.setModelCacheOwner('teacher');
  await models.openModel(url);
  await settle();
  assert.deepEqual(await models.keptModels('teacher'), { bytes: 10, count: 1 });
  calls.length = 0;
  assert.equal(await (await models.openModel(url)).text(), 'glTF model');
  assert.deepEqual(calls, ['HEAD']);
  access = 503;
  assert.ok(await models.keptModel(url), 'an outage still opens it');
  access = 404;
  await assert.rejects(models.openModel(url), /access/);
  assert.equal((await models.keptModels('teacher'))!.count, 0);

  access = 200;
  body = '{"kind":"lessoncloud-scene"}';
  await models.openModel(url);
  await settle();
  assert.equal((await models.keptModels('teacher'))!.count, 0, 'a description that can change is not kept');
  body = 'glTF model';
  await models.openModel(url);
  await settle();
  await models.forgetKeptModels();
  assert.equal(stores.size, 0);
});
