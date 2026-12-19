import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const WATCHED_AI_KEYS = new Set([
  'AI_BASE_URL',
  'AI_TEXT_BASE_URL',
  'AI_TEXT_MODEL',
  'AI_TEXT_FALLBACK_MODEL',
  'AI_VISION_BASE_URL',
  'AI_VISION_MODEL',
  'AI_IMAGE_BASE_URL',
  'AI_IMAGE_MODEL',
  'AI_IMAGE_ENABLED',
  'AI_IMAGE_SIZE',
]);

let cachedMtime = 0;
let cachedCheckedAt = 0;
let cachedValues: Record<string, string> = {};

function findEnvFile(): string | null {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    const candidate = resolve(dir, '.env');
    if (existsSync(candidate)) return candidate;
    const parent = resolve(dir, '..');
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * In development, reads updated AI endpoint/model keys from `.env` whenever the file
 * changes so rotating tunnel URLs take effect immediately without restarting Next.js.
 */
export function liveAiEnv(key: string): string | undefined {
  if (process.env.NODE_ENV !== 'development' || !WATCHED_AI_KEYS.has(key)) {
    return process.env[key];
  }
  const now = Date.now();
  if (now - cachedCheckedAt > 3000) {
    cachedCheckedAt = now;
    try {
      const envPath = findEnvFile();
      if (envPath) {
        const mtime = statSync(envPath).mtimeMs;
        if (mtime !== cachedMtime) {
          cachedMtime = mtime;
          const next: Record<string, string> = {};
          for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
            const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
            if (!match) continue;
            const k = match[1]!;
            if (!WATCHED_AI_KEYS.has(k)) continue;
            let v = match[2]!.trim();
            if (
              (v.startsWith('"') && v.endsWith('"')) ||
              (v.startsWith("'") && v.endsWith("'"))
            ) {
              v = v.slice(1, -1);
            }
            next[k] = v;
          }
          cachedValues = next;
        }
      }
    } catch {
      // Fall back to process.env if .env cannot be read.
    }
  }
  return cachedValues[key] !== undefined ? cachedValues[key] : process.env[key];
}
