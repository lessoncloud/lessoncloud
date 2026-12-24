import test from 'node:test';
import assert from 'node:assert/strict';
import { LessonModelCache } from './lesson-model-cache';

test('opening slide warms the first model, each subsequent model downloads once', async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url);
    return new Response(url);
  });
  const cache = new LessonModelCache();
  cache.warm(undefined, 'earth');
  assert.deepEqual(calls, ['earth']);
  cache.warm('earth', 'moon');
  const earth = cache.read('earth');
  assert.equal(earth, cache.read('earth'));
  assert.deepEqual(calls, ['earth']);
  await earth;
  assert.deepEqual(calls, ['earth', 'moon']);
  cache.warm('moon', 'sun');
  await cache.read('moon');
  await cache.read('sun');
  assert.equal(await (await cache.read('earth')).text(), 'earth');
  assert.deepEqual(calls, ['earth', 'moon', 'sun']);
  cache.clear();
  await cache.read('earth');
  assert.equal(calls.length, 4);
});

test('failed model downloads can be retried and old files are evicted', async (t) => {
  let calls = 0;
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('abcd', { status: ++calls === 1 ? 503 : 200 }),
  );
  const cache = new LessonModelCache(6);
  await assert.rejects(cache.read('a'), /access/);
  await cache.read('a');
  await cache.read('b');
  await cache.read('a');
  assert.equal(calls, 4);
});

test('abandoned preloads are cancelled and a stall times out', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  );
  const cache = new LessonModelCache(1024, 20);
  cache.warm(undefined, 'a');
  const previous = cache.read('a', true);
  cache.warm(undefined, 'b');
  await assert.rejects(previous, /abort/i);
  await assert.rejects(cache.read('b'), /stalled/);
});

test('the visible slide receives progress from a download already in flight', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('model'));
  const cache = new LessonModelCache();
  cache.warm(undefined, 'a');
  const progress: number[] = [];
  await cache.watch('a', new AbortController().signal, (n) => progress.push(n));
  assert.deepEqual(progress, [0, 5]);
});
