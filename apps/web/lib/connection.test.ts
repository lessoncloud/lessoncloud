import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createConnection, statusMessage, wasCancelled } from './connection';

test('a passing hiccup shows nothing; a real interruption reconnects by itself', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  let up = true;
  let restored = 0;
  const seen: string[] = [];
  const connection = createConnection(async () => { if (!up) throw new TypeError('Failed to fetch'); return true; });
  connection.subscribe(() => seen.push(connection.get()));
  connection.onRestored(() => restored++);
  await connection.check();
  assert.deepEqual(seen, []);
  up = false;
  await connection.check();
  assert.equal(connection.get(), 'unreachable');
  t.mock.timers.tick(2000);
  await settle();
  up = true;
  t.mock.timers.tick(4000);
  await settle();
  assert.equal(restored, 1);
  t.mock.timers.tick(2600);
  assert.deepEqual(seen, ['unreachable', 'back', 'ok']);
});

test('people never read a status code, and a cancelled request is not a failure', () => {
  for (const status of [0, 400, 401, 403, 404, 413, 429, 500, 502, 504]) assert.doesNotMatch(statusMessage(status), /\d|API|JSON|fetch/);
  assert.ok(wasCancelled(new DOMException('stop', 'AbortError')));
  assert.ok(!wasCancelled(new TypeError('Failed to fetch')));
});

test('the Academy uses the same connection code', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.equal(read('../../academy-app/lib/connection.ts'), read('./connection.ts').replace('apps/academy-app/lib', 'apps/web/lib'));
});

test('waiting for LessonCloud ends when it answers again, and gives up after the limit', async () => {
  let up = false;
  const connection = createConnection(async () => up);
  void connection.check();
  assert.equal(await connection.restored(700), false);
  up = true;
  void connection.check();
  assert.equal(await connection.restored(3_000), true);
  await new Promise((resolve) => setTimeout(resolve, 0));
});
