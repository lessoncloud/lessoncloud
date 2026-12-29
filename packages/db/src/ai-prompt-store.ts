/**
 * Which version of each AI prompt is in use (migration 13). `ai_prompt_versions` keeps every text
 * ever used or saved; `ai_prompt_active` names the version an administrator chose. No choice, no
 * table or an unusable text all mean the built-in text in ai-prompts.ts, so a mistake in the
 * portal can't stop lessons from being written.
 */
import { createHash } from 'node:crypto';
import { gatewayQuery, type GatewayStatement } from './db-gateway';
import { AI_PROMPTS, aiPrompt, checkPrompt, renderPrompt, type AiPromptDef, type PromptValues } from './ai-prompts';

const FRESH_MS = 60_000;
/** Beyond this, wait for the database instead of answering from memory. */
const STALE_MS = 5 * 60_000;

export interface PromptText {
  readonly text: string;
  /** `key@version`, recorded with the AI call. */
  readonly id: string;
}
type Chosen = { version: string; text: string };

export const promptHash = (text: string) => createHash('sha256').update(text).digest('hex');

/** Keeps a built-in text in the history, so it can still be read and restored after it changes. */
export const keepBuiltIn = (defs: readonly AiPromptDef[]): GatewayStatement => ({
  sql: `INSERT IGNORE INTO ai_prompt_versions (id, prompt_key, version, text_hash, body, source, created_at)
    VALUES ${defs.map(() => "(UUID(), ?, ?, ?, ?, 'code', UTC_TIMESTAMP(3))").join(', ')}`,
  params: defs.flatMap((d) => [d.key, d.version, promptHash(d.text), d.text]),
});

let cache: { at: number; rows: Map<string, Chosen> } | null = null;
let loading: Promise<Map<string, Chosen>> | null = null;

async function load() {
  const rows = new Map<string, Chosen>();
  try {
    const [result] = await gatewayQuery([
      {
        sql: `SELECT a.prompt_key, v.version, v.body FROM ai_prompt_active a
          JOIN ai_prompt_versions v ON v.id = a.version_id AND v.prompt_key = a.prompt_key`,
        params: [],
      },
    ]);
    for (const [key, version, text] of (result?.rows ?? []) as (string | null)[][]) {
      const def = aiPrompt(String(key));
      if (!def || !text) continue;
      const problem = checkPrompt(def, text);
      if (problem) console.warn(`[prompts] ${key}@${version} is not used: ${problem}`);
      else rows.set(def.key, { version: String(version), text });
    }
  } catch (error) {
    console.warn('[prompts] saved versions unavailable, using the built-in prompts', (error as Error).message);
    // A short database problem must not switch prompts back and forth.
    if (cache) {
      cache = { ...cache, at: Date.now() };
      return cache.rows;
    }
  }
  cache = { at: Date.now(), rows };
  return rows;
}

function chosen(): Promise<Map<string, Chosen>> | Map<string, Chosen> {
  const age = cache ? Date.now() - cache.at : Infinity;
  if (cache && age < FRESH_MS) return cache.rows;
  loading ??= load().finally(() => {
    loading = null;
  });
  return cache && age < STALE_MS ? cache.rows : loading;
}

/** The prompt in use, filled in with this request's values. */
export async function prompt(key: string, values: PromptValues = {}): Promise<PromptText> {
  const def = aiPrompt(key);
  if (!def) throw new Error(`Unknown AI prompt: ${key}`);
  const picked = (await chosen()).get(key);
  return {
    text: renderPrompt(picked?.text ?? def.text, values),
    id: `${key}@${picked?.version ?? def.version}`,
  };
}

let kept = false;
/** Once per server instance in production: adds the deployed built-in texts to the history. */
export async function keepBuiltIns(): Promise<void> {
  if (kept || process.env.NODE_ENV !== 'production') return;
  kept = true;
  await gatewayQuery([keepBuiltIn(AI_PROMPTS)]).catch(() => undefined);
}
