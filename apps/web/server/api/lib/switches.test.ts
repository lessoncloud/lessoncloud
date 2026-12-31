import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('every route the switches name still exists', () => {
  const modules = new URL('../modules/', import.meta.url);
  const code = readdirSync(modules, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .map((f) => readFileSync(new URL(f, modules), 'utf8'))
    .join('\n');
  const routes = [...read('./switches.ts').matchAll(/'POST \/api\/v1(\/[^']+)'/g)].map((m) => m[1]!);
  assert.ok(routes.length > 8);
  for (const route of routes) {
    // Sign-up routes are registered under /auth.
    const local = route.replace(/^\/auth/, '');
    assert.ok(code.includes(`'${local}'`), `${route} is gone`);
  }
});

test('nothing becomes public without passing the sharing switch', () => {
  for (const file of ['../modules/lesson-plans/licensing.ts', '../modules/learning-agent/model-shares.ts'])
    assert.match(read(file), /assert(Publish|Sharing)Allowed\([^)]*\)[^{]*\{\n\s*assertFeatureOn\('sharing'\)/);
});
