/** Tells the person what is really happening, and stops the work when they cancel. */
import { randomUUID } from 'node:crypto';
import { JobGone, type JobsClient } from './jobs';

interface Step {
  id: string;
  label: string;
  status: 'working' | 'complete' | 'failed';
  detail?: string;
  updatedAt: string;
  usage?: Usage;
}
export interface Usage {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}
const FLUSH_MS = 700;
const HEARTBEAT_MS = 30_000;
const MAX_REPLY = 16_000;

export class Reporter {
  private readonly stop = new AbortController();
  private steps: Step[] = [];
  private stepsChanged = false;
  private events: unknown[] = [];
  private sending: Promise<void> = Promise.resolve();
  private lastSent = Date.now();
  private readonly timer: NodeJS.Timeout;
  private attemptId = '';
  private length = 0;

  constructor(
    private readonly jobs: Pick<JobsClient, 'progress'>,
    private readonly jobId: string,
  ) {
    this.timer = setInterval(() => {
      if (this.stepsChanged || this.events.length || Date.now() - this.lastSent > HEARTBEAT_MS)
        void this.flush();
    }, FLUSH_MS);
  }

  /** Aborts when the person cancels. */
  get signal(): AbortSignal {
    return this.stop.signal;
  }

  step(id: string, label: string, status: Step['status'], detail?: string) {
    const step: Step = {
      id,
      label,
      status,
      ...(detail ? { detail: detail.slice(0, 300) } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.put(step);
    this.events.push({ type: 'step', ...step });
  }

  usage(stage: string, usage: Usage) {
    this.put({
      id: `usage-${stage}`,
      label: 'Model usage',
      status: 'complete',
      detail: `${usage.provider} · ${usage.model} · ${usage.inputTokens} input / ${usage.outputTokens} output tokens`,
      updatedAt: new Date().toISOString(),
      usage,
    });
    this.events.push({ type: 'usage', stage, ...usage });
  }

  private put(step: Step) {
    const index = this.steps.findIndex((item) => item.id === step.id);
    if (index < 0) this.steps = [...this.steps, step].slice(-16);
    else this.steps[index] = step;
    this.stepsChanged = true;
  }

  /** Visible words of a reply. A new attempt replaces the text of the one before. */
  startText() {
    this.attemptId = randomUUID();
    this.length = 0;
    this.events.push({ type: 'text-start', attemptId: this.attemptId });
  }
  text(delta: string) {
    if (this.length + delta.length > MAX_REPLY) return;
    this.length += delta.length;
    const last = this.events.at(-1) as { type?: string; delta?: string } | undefined;
    if (last?.type === 'text-delta') last.delta += delta;
    else
      this.events.push({
        type: 'text-delta',
        attemptId: this.attemptId,
        delta,
      });
  }
  endText() {
    this.events.push({ type: 'text-end', attemptId: this.attemptId });
  }

  /** One request at a time, in order. A missed update is not worth failing the work over. */
  flush(): Promise<void> {
    this.sending = this.sending.then(async () => {
      if (this.stop.signal.aborted) return;
      const events = this.events.splice(0, 100);
      const steps = this.stepsChanged ? this.steps : undefined;
      this.stepsChanged = false;
      this.lastSent = Date.now();
      try {
        const { cancelled } = await this.jobs.progress(this.jobId, steps, events);
        if (cancelled) this.stop.abort(new JobGone());
      } catch (error) {
        if (error instanceof JobGone) this.stop.abort(error);
        else if (steps) this.stepsChanged = true;
      }
    });
    return this.sending;
  }

  async close() {
    clearInterval(this.timer);
    await this.sending;
    while (this.events.length && !this.stop.signal.aborted) await this.flush();
    if (this.stepsChanged) await this.flush();
  }
}
