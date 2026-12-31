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
import { after } from 'next/server';
import { withTenant } from '@lessoncloud/db';
import { keepBuiltIns, type PromptText } from '@lessoncloud/db/ai-prompt-store';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { pausedMessage } from '@lessoncloud/db/platform-switches';
import { serviceUnreachable, workerStopped } from '@lessoncloud/db/team-alerts';
import { alertTeam } from './team-alerts';
import { ConflictError } from './errors';
import { assertFeatureOn } from './switches';
import type { TextbookSearch } from './textbooks';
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
  /** When the whole piece of work must be done (epoch ms). Calls that can't finish by then fail at once. */
  readonly deadline?: number;
  /** Which step of a longer job a call belongs to, for the harness map. */
  readonly trace?: { readonly step: string; readonly label: string };
  /** The task making the calls. A change to a lesson has its own task, but charges the lesson. */
  readonly runId?: string;
}

/** AI for one person. `AI_JOBS=off`, or an administrator's switch, turns it off (calls then fall back or report it). */
export function aiConfig(
  env: { AI_JOBS?: string },
  p: { tenantId: string; userId: string },
  options: { checkBalance?: boolean; lessonPlanId?: string } = {},
): AiConfig | null {
  return env.AI_JOBS === 'off' || pausedMessage('ai')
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
/** Longer inside a build: its own calls can keep every worker busy, and then waiting is right. */
const UNCLAIMED_IN_RUN_MS = 75_000;
/** Quick answers take about a second, so look often at first. Each look is itself a round trip. */
const POLL_MS = [500, 150, 150, 150, 150, 300, 300, 300, 600, 600, 1000];

/** Status checks in a row that may fail before a call gives up. */
const MISSED_CHECKS = 4;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Finish `work` without making the person wait for it; Next keeps the function alive until then. */
function afterwards(work: () => Promise<unknown>) {
  try {
    after(work);
  } catch {
    void work().catch(() => undefined);
  }
}

/**
 * Told at each check while a call is waiting: whether a worker has started it, and the part of the
 * answer written so far. The text stays empty when the worker on the PC doesn't stream yet.
 */
export type JobUpdate = (update: { started: boolean; text: string }) => void;

/**
 * Queue one AI request and wait for the worker's answer. `payload.type` tells the worker what to
 * do (see cpanel/gateway/worker/worker.php); the result is whatever the worker posts.
 */
export async function runAiJob<T = Record<string, unknown>>(
  ai: AiConfig,
  payload: Record<string, unknown>,
  timeoutMs: number,
  onDone?: (result: T, jobId: string) => Promise<void>,
  feature = 'chat',
  /** Checked while the job is being queued; if it refuses, the job is closed and the call fails. */
  allowed?: Promise<unknown>,
  onUpdate?: JobUpdate,
): Promise<T> {
  const id = randomUUID();
  const close = (error: string) =>
    withTenant(ai.tenantId, (db) =>
      db.job.updateMany({
        where: { id, status: { in: ['queued', 'active'] } },
        data: { status: 'failed', error, finishedAt: new Date() },
      }),
    ).catch(() => undefined);
  // One round trip; Prisma's create would read the row back in a second one.
  const [queued, permission] = await Promise.allSettled([
    gatewayQuery([
      {
        sql: `INSERT INTO jobs (id, tenant_id, queue, status, entity_type, entity_id, payload, max_attempts, created_at, updated_at)
          VALUES (?, ?, 'ai_enrichment', 'queued', 'ai_call', ?, ?, 2, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        // Who asked and for which step, so the harness map can show a person their own calls.
        params: [id, ai.tenantId, `${ai.userId}:${feature}`.slice(0, 60), JSON.stringify(payload)],
      },
    ]),
    allowed,
  ]);
  if (permission.status === 'rejected') {
    if (queued.status === 'fulfilled') await close('Not enough credits.');
    throw permission.reason;
  }
  if (queued.status === 'rejected') throw queued.reason;
  const started = Date.now();
  let missed = 0;
  for (let i = 0; ; i++) {
    await sleep(POLL_MS[Math.min(i, POLL_MS.length - 1)] ?? 1000);
    let job;
    try {
      job = await withTenant(ai.tenantId, (db) =>
        db.job.findUnique({ where: { id }, select: { status: true, result: true, error: true } }),
      );
      missed = 0;
    } catch (error) {
      // The job goes on without us. A short break in the connection should not throw its answer away.
      if (++missed > MISSED_CHECKS || (ai.deadline && Date.now() > ai.deadline)) throw error;
      await sleep(1500);
      continue;
    }
    if (!job) throw new AiError(502, 'The AI request disappeared.');
    if (job.status === 'completed') {
      const result = (job.result ?? {}) as T;
      if (onDone) afterwards(() => onDone(result, id));
      return result;
    }
    if (job.status === 'failed') {
      // The worker ran but couldn't reach the AI service (Cloudflare 52x/530, gateway 502–504).
      const unreachable = /answered (50[234]|52\d|530)\b/.test(job.error ?? '');
      if (unreachable) afterwards(async () => (await serviceUnreachable()) && alertTeam('ai_service'));
      throw new AiError(
        unreachable ? 503 : 502,
        unreachable
          ? 'The AI service can’t be reached right now. Try again in a few minutes.'
          : job.error || 'The AI request failed.',
      );
    }
    if (onUpdate) {
      const partial = (job.result as { partial?: unknown } | null)?.partial;
      onUpdate({ started: job.status === 'active', text: typeof partial === 'string' ? partial : '' });
    }
    const waited = Date.now() - started;
    const patience = ai.deadline ? UNCLAIMED_IN_RUN_MS : UNCLAIMED_MS;
    const late = !!ai.deadline && Date.now() > ai.deadline;
    // A quick call (Home's prompt check) gives up on a missing worker sooner.
    const unclaimed = job.status === 'queued' && (late || waited > Math.min(patience, timeoutMs));
    if (unclaimed || late || waited > timeoutMs + patience) {
      // Close it so a late worker does not do work nobody is waiting for.
      await close(unclaimed ? 'No AI worker picked this up.' : 'Timed out waiting for the AI.');
      // Busy workers also leave a call waiting; only a stopped one is worth an email.
      if (unclaimed) afterwards(async () => (await workerStopped()) && alertTeam('ai_worker'));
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
    /** Told which books and pages the AI service used; not called when the worker doesn't report them. */
    onBooks?: (books: unknown) => void;
    /** What the answer is for, recorded with its credit charge. */
    feature?: string;
    /** The prompt versions the messages were made from, recorded with the call. */
    prompts?: readonly PromptText[];
    /** Asks the worker to pass the answer on while it is written. */
    onUpdate?: JobUpdate;
  } = {},
) {
  const left = ai.deadline ? ai.deadline - Date.now() : Infinity;
  if (left < 8_000) throw new AiError(504, 'There was no time left for this step.');
  const timeoutMs = Math.min(options.timeoutMs ?? 90_000, left);
  const sent = inputTokens(messages);
  const allowed = ai.checkBalance
    ? requireCredits(ai, chatCredits(sent, options.maxTokens ?? 1000))
    : undefined;
  // Short answers are queued while the balance is checked. Anything longer waits for the check.
  if ((options.maxTokens ?? Infinity) > 1000) await allowed;
  const result = await runAiJob<{ text?: string; books?: unknown; usage?: { input?: unknown; output?: unknown } }>(
    ai,
    {
      type: 'chat',
      messages,
      json: !!options.json,
      ...(options.maxTokens ? { maxTokens: options.maxTokens } : {}),
      ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(options.library ? { library: options.library } : {}),
      ...(options.prompts ? { prompts: [...new Set(options.prompts.flatMap((p) => p.id.split('+')))].filter(Boolean) } : {}),
      timeoutSeconds: Math.ceil(timeoutMs / 1000),
      ...(options.onUpdate ? { progress: true } : {}),
      // The worker ignores this and `prompts`; it says which build and step the call was for.
      ...(ai.trace ? { trace: { ...ai.trace, run: ai.runId ?? ai.lessonPlanId } } : {}),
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
    options.feature,
    allowed,
    options.onUpdate,
  );
  afterwards(keepBuiltIns);
  if (options.library && result.books) options.onBooks?.(result.books);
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
  if (!ai) assertFeatureOn('ai');
  if (!ai)
    throw new ConflictError('AI is not set up on this server yet.', 'AI_NOT_CONFIGURED');
  return ai;
}
