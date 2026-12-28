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
import { chargeCredits, requireCredits } from './credit-ledger';
import { CREDIT_RATES, chatCredits, estimateTokens } from '../../../lib/credit-rates';

export interface AiConfig {
  readonly tenantId: string;
  /** Who pays for the call in credits. */
  readonly userId: string;
  /**
   * Check the balance covers each call before it runs. Off inside a run that was already checked
   * when it started (an agent turn), so a long run is never cut off halfway.
   */
  readonly checkBalance: boolean;
  /** The lesson this work is for (or the task building it), recorded with each charge. */
  readonly lessonPlanId?: string;
}

/** AI for one person. `AI_JOBS=off` turns it off (calls then fall back or report it). */
export function aiConfig(
  env: { AI_JOBS?: string },
  p: { tenantId: string; userId: string },
  options: { checkBalance?: boolean; lessonPlanId?: string } = {},
): AiConfig | null {
  return env.AI_JOBS === 'off'
    ? null
    : {
        tenantId: p.tenantId,
        userId: p.userId,
        checkBalance: options.checkBalance ?? true,
        ...(options.lessonPlanId ? { lessonPlanId: options.lessonPlanId } : {}),
      };
}

/** Tokens in a request: its text, plus a fixed amount for each picture. */
function inputTokens(messages: ChatMessage[]) {
  let characters = 0,
    images = 0;
  for (const m of messages)
    if (typeof m.content === 'string') characters += m.content.length;
    else
      for (const part of m.content)
        if (part.type === 'text') characters += part.text.length;
        else images++;
  return estimateTokens(characters) + images * CREDIT_RATES.imageInputTokens;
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
  onDone?: (result: T, jobId: string) => Promise<void>,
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
    if (job.status === 'completed') {
      const result = (job.result ?? {}) as T;
      await onDone?.(result, id);
      return result;
    }
    if (job.status === 'failed') {
      // The worker ran but couldn't reach the AI service (Cloudflare 52x/530, gateway 502–504).
      const unreachable = /answered (50[234]|52\d|530)\b/.test(job.error ?? '');
      throw new AiError(
        unreachable ? 503 : 502,
        unreachable
          ? 'The AI service can’t be reached right now. Try again in a few minutes.'
          : job.error || 'The AI request failed.',
      );
    }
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
    /** What the answer is for, recorded with its credit charge. */
    feature?: string;
  } = {},
) {
  const timeoutMs = options.timeoutMs ?? 90_000;
  const sent = inputTokens(messages);
  if (ai.checkBalance)
    await requireCredits(ai, chatCredits(sent, options.maxTokens ?? 1000));
  const result = await runAiJob<{ text?: string; usage?: { input?: unknown; output?: unknown } }>(
    ai,
    {
      type: 'chat',
      messages,
      json: !!options.json,
      ...(options.maxTokens ? { maxTokens: options.maxTokens } : {}),
      ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
      timeoutSeconds: Math.ceil(timeoutMs / 1000),
    },
    timeoutMs,
    // Charged on the tokens the AI service reports, or an estimate from the text when it doesn't.
    async (answer, jobId) => {
      const reported = (n: unknown) => (Number.isSafeInteger(n) && (n as number) >= 0 ? (n as number) : null);
      const used = chatCredits(
        reported(answer.usage?.input) ?? sent,
        reported(answer.usage?.output) ??
          estimateTokens(typeof answer.text === 'string' ? answer.text.length : 0),
      );
      await chargeCredits(ai, `ai:${(options.feature ?? 'chat').slice(0, 40)}:${jobId}`, used, {
        lessonPlanId: ai.lessonPlanId,
      });
    },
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
