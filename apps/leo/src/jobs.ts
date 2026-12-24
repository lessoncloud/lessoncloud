/** The only way Leo reaches the platform: four actions on cpanel/gateway/public/jobs.php. */
import type { LeoResult } from '@lessoncloud/types';
import type { LeoConfig } from './config';

export interface LeoJob {
  id: string;
  attempt: number;
  maxAttempts: number;
  payload: { workspace?: unknown } | null;
  task: { id: string; kind: string; input: unknown } | null;
}

/** The person stopped the work, or it expired. There is nothing left to report. */
export class JobGone extends Error {}

export class JobsError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(
      code === 'unknown_env'
        ? 'The server has no jobs_token for this environment. Add LEO_JOBS_TOKEN to its config.php.'
        : code === 'bad_token'
          ? 'The server refused LEO_JOBS_TOKEN. It must equal jobs_token in its config.php.'
          : `The job service answered ${status || 'nothing'} (${code}).`,
    );
  }
}

export class JobsClient {
  constructor(private readonly config: LeoConfig) {}

  private async call<T>(body: Record<string, unknown>, tries = 3): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.send<T>(body);
      } catch (error) {
        const temporary = error instanceof JobsError && (error.status === 0 || error.status >= 500);
        if (!temporary || attempt >= tries) throw error;
        await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
      }
    }
  }

  private async send<T>(body: Record<string, unknown>): Promise<T> {
    let response: Response;
    try {
      response = await fetch(this.config.LEO_JOBS_URL, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(30_000),
        headers: {
          'content-type': 'application/json',
          'x-jobs-env': this.config.LEO_JOBS_ENV,
          authorization: `Bearer ${this.config.LEO_JOBS_TOKEN}`,
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new JobsError(0, 'unreachable');
    }
    const data = (await response.json().catch(() => null)) as
      (T & { ok?: boolean; error?: string }) | null;
    if (response.ok && data?.ok) return data;
    if (data?.error === 'job_not_active' || data?.error === 'job_not_found') throw new JobGone();
    // Shared hosting sometimes answers with an HTML challenge instead of the script.
    throw new JobsError(data ? response.status : 503, data?.error ?? 'not_json');
  }

  // Never retried: a claim whose answer was lost may have succeeded, and would be taken twice.
  claim = () =>
    this.call<{ job: LeoJob | null }>({ action: 'claim', queues: ['learning'], worker: 'leo' }, 1);
  // Events are appended, so a retry could show the same words twice.
  progress = (id: string, progress?: unknown[], events: unknown[] = []) =>
    this.call<{ cancelled: boolean }>(
      { action: 'progress', id, ...(progress ? { progress } : {}), events },
      events.length ? 1 : 3,
    );
  complete = (id: string, result: LeoResult) => this.call({ action: 'complete', id, result }, 5);
  fail = (id: string, error: string, retry: boolean) =>
    this.call<{ status: string }>({ action: 'fail', id, error: error.slice(0, 191), retry }, 5);
}
