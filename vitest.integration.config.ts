import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const here = dirname(fileURLToPath(import.meta.url));

process.env.LEARNING_HARNESS_VERSION ??= '1';
const envPath = resolve(here, '.env');
if (existsSync(envPath)) {
  for (const rawLine of readFileSync(envPath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator === -1) continue;
    const key = line.slice(0, separator).trim();
    // The suite configures its own AI providers (local mock servers). A developer's real model
    // settings — timeouts, routing, a secondary or cloud model — must not leak in, or the tests
    // call a real endpoint and fail only on that machine. Blank them (rather than skip them) so
    // the app's own .env loader (loadRootEnv) does not fill them in later either.
    if (/^(AI_|OPENROUTER_)/.test(key)) {
      if (process.env[key] === undefined) process.env[key] = '';
      continue;
    }
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: {
      '@': resolve(here, 'src'),
    },
  },
  test: {
    environment: 'node',
    include: ['test/api/**/*.test.ts', 'test/jobs/**/*.test.ts', 'test/db/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
