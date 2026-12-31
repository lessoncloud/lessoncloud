import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { featureLabel } from './ai-features';

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /(?<!\.test)\.ts$/.test(e.name) ? [join(dir, e.name)] : []));

test('every feature the web app charges for has a name in AI costs', () => {
  const own = readFileSync(new URL('./ai-features.ts', import.meta.url), 'utf8');
  const used = new Set(
    files(new URL('../../web/server/api', import.meta.url).pathname.replaceAll('%20', ' ')).flatMap((f) => {
      const text = readFileSync(f, 'utf8');
      return [...[...text.matchAll(/feature: ?'([a-z_]+)'/g)].map((m) => m[1]!), ...[...text.matchAll(/`ai:([a-z_]+):/g)].map((m) => m[1]!)];
    }),
  );
  assert.ok(used.size > 8);
  assert.deepEqual([...used].filter((name) => !own.includes(`'ai:${name}'`)), []);
});

test('an unknown feature is still readable', () => {
  assert.equal(featureLabel('ai:new_thing'), 'New thing');
  assert.equal(featureLabel('task:other'), 'Other background work');
});
