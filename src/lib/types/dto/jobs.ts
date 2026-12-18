import { z } from 'zod';

/**
 * Asynchronous job status (GET /api/v1/jobs/:id, SRS FR-6.5, §3.10).
 *
 * Every queued operation is mirrored into PostgreSQL (`jobs`) so clients can poll state
 * without exposing internal job payload fields.
 */
export const jobStatusSchema = z.enum(['queued', 'active', 'completed', 'failed', 'delayed']);
export type JobStatusName = z.infer<typeof jobStatusSchema>;

export const jobIdParamsSchema = z.object({ id: z.string().uuid() });
export type JobIdParams = z.infer<typeof jobIdParamsSchema>;

export interface JobStatusView {
  readonly id: string;
  /** Queue name in §3.10 vocabulary, e.g. `chain-license`. */
  readonly queue: string;
  readonly status: JobStatusName;
  readonly entityType: string | null;
  readonly entityId: string | null;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly error: string | null;
  readonly result: Record<string, unknown> | null;
  /** True while the job has not reached a terminal state, so a client knows to keep polling. */
  readonly inProgress: boolean;
  readonly startedAt: string | null;
  readonly finishedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}
