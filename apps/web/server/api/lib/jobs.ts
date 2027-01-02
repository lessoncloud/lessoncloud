/**
 * Background jobs (architecture: "One lesson, start to finish").
 *
 * A job is a row in the MySQL `jobs` table. The web app only writes the row and returns; Leo, the
 * orchestrator PC, claims queued rows through cpanel/gateway/public/jobs.php, runs the AI work and posts
 * the result back. The browser polls the row. The web server never executes a job.
 */
import type { QueueName } from '@lessoncloud/types';

export interface JobRecord {
  readonly id: string;
  readonly queue: QueueName;
  readonly tenantId: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly payload: Record<string, unknown>;
  readonly maxAttempts: number;
}

export interface EnqueuedJob {
  readonly id: string;
  readonly queue: QueueName;
  readonly enqueued: boolean;
  readonly error?: string;
}

export type JobDispatcher = (record: JobRecord) => Promise<void>;

export interface JobProducerOptions {
  /** Injected for tests; by default the stored row is the whole hand-off. */
  readonly dispatch?: JobDispatcher;
  readonly onEnqueued?: (job: EnqueuedJob) => Promise<void>;
}

export class JobProducer {
  private readonly dispatch?: JobDispatcher;
  private readonly onEnqueued?: (job: EnqueuedJob) => Promise<void>;

  constructor(options: JobProducerOptions = {}) {
    this.dispatch = options.dispatch;
    this.onEnqueued = options.onEnqueued;
  }

  async enqueue(record: JobRecord): Promise<EnqueuedJob> {
    try {
      await this.dispatch?.(record);
      const result: EnqueuedJob = { id: record.id, queue: record.queue, enqueued: true };
      await this.onEnqueued?.(result);
      return result;
    } catch (error) {
      return {
        id: record.id,
        queue: record.queue,
        enqueued: false,
        error: (error as Error).message,
      };
    }
  }

  async counts(): Promise<Partial<Record<QueueName, number>>> {
    return {};
  }

  async close(): Promise<void> {}
}
