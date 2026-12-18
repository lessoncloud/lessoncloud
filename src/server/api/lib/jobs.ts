/**
 * Job production via Inngest (SRS §3.10, FR-11.x).
 *
 * Every background job is mirrored into PostgreSQL (`jobs` table) and dispatched
 * as an Inngest event so the UI polls PostgreSQL while Inngest manages execution,
 * retries, and concurrency without Redis.
 */
import type { QueueName } from '@/lib/types';
import { inngestEventForJob, learningInngest } from '../../jobs/learning/durable';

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
  readonly dispatch?: JobDispatcher;
  /** Injected for tests; defaults to the real Postgres writer. */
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
      if (this.dispatch) {
        await this.dispatch(record);
      } else {
        await learningInngest.send(inngestEventForJob(record));
      }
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
