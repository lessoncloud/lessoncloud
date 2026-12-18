import { REPO_ROOT } from '@/lib/db/env';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

/** The configured staging root, resolved once per call (uses `/tmp` on Vercel). */
export function stagingRoot(): string {
  const base = process.env.VERCEL ? tmpdir() : REPO_ROOT;
  return resolve(base, process.env['STAGING_DIR'] ?? '.staging');
}

export function isInsideStaging(path: string): boolean {
  const root = stagingRoot();
  const resolved = resolve(path);
  return resolved === root || resolved.startsWith(`${root}/`);
}

/** Removes a staged file inside the configured staging root. */
export async function removeStagedFile(path: string): Promise<void> {
  if (!isInsideStaging(path)) return;

  await rm(resolve(path), { force: true });
}
