/**
 * Loads the repository-root `.env` / `.env.local` for the API and the Node/tsx scripts.
 *
 * Prisma only loads a `.env` sitting next to the schema, and Next.js only reads its own app
 * folder, but this monorepo keeps one `.env.local` at the repository root.
 * Values already present in the environment always win.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function findRepoRoot(): string {
  // packages/db/src → repo root. In Next.js server bundles import.meta.url points into
  // apps/web/.next/, so also walk up from the working directory.
  const candidates = [
    resolve(dirname(fileURLToPath(import.meta.url)), '../../..'),
    process.cwd(),
    resolve(process.cwd(), '../..'),
  ];
  for (const candidate of candidates) {
    if (existsSync(resolve(candidate, 'packages', 'db', 'prisma', 'schema.prisma')))
      return candidate;
  }
  return process.cwd();
}

export const REPO_ROOT = findRepoRoot();

function parseEnvFile(contents: string): Record<string, string> {
  const parsed: Record<string, string> = {};
  for (const rawLine of contents.split('\n')) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;

    const separator = line.indexOf('=');
    if (separator === -1) continue;

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    parsed[key] = value;
  }
  return parsed;
}

/**
 * Loads local settings without replacing credentials supplied by the process/container.
 * Reads `.env.local` over `.env`, the same precedence Next.js uses.
 */
export function loadRootEnv(options: { override?: boolean } = {}): Record<string, string> {
  const parsed: Record<string, string> = {};
  for (const name of ['.env', '.env.local']) {
    const envPath = resolve(REPO_ROOT, name);
    if (existsSync(envPath)) Object.assign(parsed, parseEnvFile(readFileSync(envPath, 'utf8')));
  }

  const override = options.override ?? false;
  for (const [key, value] of Object.entries(parsed)) {
    if (override || process.env[key] === undefined) process.env[key] = value;
  }
  return parsed;
}
