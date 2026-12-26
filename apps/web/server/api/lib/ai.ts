/**
 * AI work for the web app, through the `jobs` table (AGENTS.md: no AI runs in the web app).
 *
 * Each call writes a queued row on the `ai_enrichment` queue and waits for its result. The AI
 * worker on the database PC (cpanel/gateway/worker) claims the row through jobs.php, asks the
 * LessonCloud AI service (API.md) and posts the answer back. The web app never holds the AI key.
 *
 * If no worker picks a call up within a short time, it fails with a retryable error so callers can
 * fall back (the outline template, rule-based intent) instead of waiting for nothing.
 */
import { randomUUID } from 'node:crypto';
import { withTenant, type Prisma } from '@lessoncloud/db';
import { ConflictError } from './errors';
import type { TextbookSearch } from './textbooks';

export interface AiConfig {
  readonly tenantId: string;
}

/** AI for one workspace. `AI_JOBS=off` turns it off (calls then fall back or report it). */
export function aiConfig(env: { AI_JOBS?: string }, tenantId: string): AiConfig | null {
  return env.AI_JOBS === 'off' ? null : { tenantId };
}

export class AiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'AiError';
  }
  /** Busy, offline or rate-limited: worth trying again shortly. */
  get retryable() {
    return this.status === 429 || this.status >= 500;
  }
}

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[];
};

/** How long a queued call may wait for a worker to claim it before we give up. */
const UNCLAIMED_MS = 25_000;
const POLL_MS = [400, 600, 800, 1000];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Queue one AI request and wait for the worker's answer. `payload.type` tells the worker what to
 * do (see cpanel/gateway/worker/worker.php); the result is whatever the worker posts.
 */
export async function runAiJob<T = Record<string, unknown>>(
  ai: AiConfig,
  payload: Record<string, unknown>,
  timeoutMs: number,
): Promise<T> {
  const id = randomUUID();
  await withTenant(ai.tenantId, (db) =>
    db.job.create({
      data: {
        id,
        tenantId: ai.tenantId,
        queue: 'ai_enrichment',
        entityType: 'ai_call',
        entityId: id,
        payload: payload as Prisma.InputJsonValue,
        maxAttempts: 2,
      },
    }),
  );
  const started = Date.now();
  for (let i = 0; ; i++) {
    await sleep(POLL_MS[Math.min(i, POLL_MS.length - 1)] ?? 1000);
    const job = await withTenant(ai.tenantId, (db) =>
      db.job.findUnique({ where: { id }, select: { status: true, result: true, error: true } }),
    );
    if (!job) throw new AiError(502, 'The AI request disappeared.');
    if (job.status === 'completed') return (job.result ?? {}) as T;
    if (job.status === 'failed') throw new AiError(502, job.error || 'The AI request failed.');
    const waited = Date.now() - started;
    // A quick call (Home's prompt check) gives up on a missing worker sooner.
    const unclaimed = job.status === 'queued' && waited > Math.min(UNCLAIMED_MS, timeoutMs);
    if (unclaimed || waited > timeoutMs + UNCLAIMED_MS) {
      // Close it so a late worker does not do work nobody is waiting for.
      await withTenant(ai.tenantId, (db) =>
        db.job.updateMany({
          where: { id, status: { in: ['queued', 'active'] } },
          data: {
            status: 'failed',
            error: unclaimed ? 'No AI worker picked this up.' : 'Timed out waiting for the AI.',
            finishedAt: new Date(),
          },
        }),
      ).catch(() => undefined);
      throw new AiError(
        unclaimed ? 503 : 504,
        unclaimed
          ? 'The AI worker is not running. Try again shortly.'
          : 'The AI service took too long to answer.',
      );
    }
  }
}

/** A text answer from the AI, through the jobs queue. */
export async function chat(
  ai: AiConfig,
  messages: ChatMessage[],
  options: {
    json?: boolean;
    maxTokens?: number;
    temperature?: number;
    timeoutMs?: number;
    /** Give the model passages from the textbooks of this board and class. */
    library?: TextbookSearch;
  } = {},
) {
  const timeoutMs = options.timeoutMs ?? 90_000;
  const result = await runAiJob<{ text?: string }>(
    ai,
    {
      type: 'chat',
      messages,
      json: !!options.json,
      ...(options.maxTokens ? { maxTokens: options.maxTokens } : {}),
      ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(options.library ? { library: options.library } : {}),
      timeoutSeconds: Math.ceil(timeoutMs / 1000),
    },
    timeoutMs,
  );
  const text = typeof result.text === 'string' ? result.text : '';
  if (!text.trim()) throw new AiError(502, 'The AI service returned an empty answer.');
  return text;
}

/** Parse a JSON object out of a model's answer, tolerating code fences or text around it. */
export function parseJsonAnswer(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{'),
      end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new AiError(502, 'The AI service did not return valid JSON.');
  }
}

export function requireAi(ai: AiConfig | null): AiConfig {
  if (!ai)
    throw new ConflictError('AI is not set up on this server yet.', 'AI_NOT_CONFIGURED');
  return ai;
}
