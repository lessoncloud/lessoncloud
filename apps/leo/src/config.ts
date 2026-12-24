import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const blank = (value: unknown) => (value === '' ? undefined : value);
const schema = z.object({
  LEO_JOBS_URL: z.string().url(),
  LEO_JOBS_ENV: z.enum(['prod', 'staging']),
  LEO_JOBS_TOKEN: z.string().min(32, 'must match jobs_token in the server config.php'),
  LEO_AI_BASE_URL: z.preprocess(blank, z.string().url().default('http://127.0.0.1:8080/v1')),
  LEO_AI_KEY: z.string().min(8, 'create a key in the AI control panel under Platforms and keys'),
  LEO_TEXT_MODEL: z.preprocess(blank, z.string().default('auto')),
  LEO_IMAGES: z.preprocess(blank, z.enum(['true', 'false']).default('true')),
});
export type LeoConfig = z.infer<typeof schema>;

/**
 * Reads only the LEO_ settings from the repository's .env files. Leo must never hold the database
 * gateway secret, so nothing else in those files is loaded.
 */
export function loadConfig(): LeoConfig {
  const root = resolve(__dirname, '../../..');
  const values: Record<string, string> = {};
  for (const name of ['.env', '.env.local']) {
    const path = resolve(root, name);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const match = line.trim().match(/^(LEO_[A-Z_]+)=(.*)$/);
      if (match) values[match[1]!] = match[2]!.trim().replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  for (const [key, value] of Object.entries(process.env))
    if (key.startsWith('LEO_') && value !== undefined) values[key] = value;
  const parsed = schema.safeParse(values);
  if (!parsed.success)
    throw new Error(
      `Leo is not set up. Fix these in .env:\n${parsed.error.issues
        .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
        .join('\n')}`,
    );
  return parsed.data;
}
