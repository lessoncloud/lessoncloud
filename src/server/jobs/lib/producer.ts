import type { QueueName } from '@/lib/types';

export interface WorkerProducer {
  enqueue(params: {
    readonly id: string;
    readonly queue: QueueName;
    readonly payload: Record<string, unknown>;
    readonly maxAttempts: number;
  }): Promise<{ enqueued: boolean; error?: string }>;
  close(): Promise<void>;
}
