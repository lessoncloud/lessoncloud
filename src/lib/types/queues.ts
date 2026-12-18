/**
 * Asynchronous job contracts (SRS §3.10).
 *
 * Background operations run through Managed Inngest so API handlers stay fast
 * and degrade gracefully (NFR-REL.1). Retry policies live here in one place.
 */

export const QUEUE_NAMES = [
  'learning',
  'ai-enrichment',
  'asset-store',
  'chain-license',
  'notify',
] as const;

export type QueueName = (typeof QUEUE_NAMES)[number];

export interface QueuePolicy {
  readonly name: QueueName;
  /** Total attempts = 1 initial run + automatic retries (§3.10). */
  readonly attempts: number;
  readonly backoff: { readonly type: 'exponential' | 'fixed'; readonly delayMs: number };
  /** Plain-language description of the documented retry policy. */
  readonly policy: string;
  /** Concurrency default for the queue policy (§3.10). */
  readonly defaultConcurrency: number;
}

export const QUEUE_POLICIES: Readonly<Record<QueueName, QueuePolicy>> = {
  learning: {
    name: 'learning',
    attempts: 2,
    backoff: { type: 'fixed', delayMs: 2000 },
    policy: 'Bounded source extraction and reviewed learning draft generation',
    defaultConcurrency: 2,
  },
  'ai-enrichment': {
    name: 'ai-enrichment',
    attempts: 2,
    backoff: { type: 'fixed', delayMs: 2_000 },
    policy: '1 automatic retry with a stricter prompt, then flagged needs_manual_review',
    defaultConcurrency: 2,
  },
  'asset-store': {
    name: 'asset-store',
    attempts: 3,
    backoff: { type: 'exponential', delayMs: 2_000 },
    policy: '3 retries, exponential backoff',
    defaultConcurrency: 4,
  },
  'chain-license': {
    name: 'chain-license',
    attempts: 3,
    backoff: { type: 'exponential', delayMs: 3_000 },
    policy:
      "3 retries, exponential backoff; failure keeps status at 'approved' (never silently 'published')",
    defaultConcurrency: 2,
  },
  notify: {
    name: 'notify',
    attempts: 2,
    backoff: { type: 'fixed', delayMs: 1_000 },
    policy: 'Best-effort, 1 retry',
    defaultConcurrency: 4,
  },
};

/** Poll-facing job states (GET /api/v1/jobs/{id}, FR-6.5). */
export const JOB_STATUSES = ['queued', 'active', 'completed', 'failed', 'delayed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Maps queued state labels to the API's documented job status vocabulary. */
export const BULLMQ_STATE_TO_JOB_STATUS: Readonly<Record<string, JobStatus>> = {
  waiting: 'queued',
  'waiting-children': 'queued',
  prioritized: 'queued',
  delayed: 'delayed',
  active: 'active',
  completed: 'completed',
  failed: 'failed',
};

/**
 * Maps `jobs.queue` Prisma enum values (`chain_license`) to wire queue names (`chain-license`).
 */
export const JOB_QUEUE_DB_TO_NAME: Readonly<Record<string, string>> = {
  ai_enrichment: 'ai-enrichment',
  ipfs_pin: 'asset-store',
  blender_optimize: 'blender-optimize',
  chain_license: 'chain-license',
  xr_publish: 'xr-publish',
  notify: 'notify',
  learning: 'learning',
  skill_credential: 'skill-credential',
};

/**
 * Normalises a `jobs.queue` value to its §3.10 name.
 *
 * Falls back to the input rather than throwing: a queue added to the Prisma enum before this
 * map is a display bug, and a 500 on a read endpoint would be a worse one.
 */
export function queueNameFromDb(value: string): string {
  return JOB_QUEUE_DB_TO_NAME[value] ?? value;
}
