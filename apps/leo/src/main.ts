/**
 * Leo: takes queued AI work from the platform, does it with the models on this PC, posts it back.
 *
 *   npm run leo          run until stopped (Ctrl+C finishes the current job first)
 *   npm run leo:check    test the settings and both connections, then exit
 */
import { Ai, AiUnavailable, WorkError } from './ai';
import { loadConfig, type LeoConfig } from './config';
import { JobGone, JobsClient, JobsError, type LeoJob } from './jobs';
import { Reporter } from './reporter';
import { work } from './work';

const IDLE_MS = 3000;
/** The key allows 60 requests a minute, so an idle Leo must not spend them on asking "are you up?". */
const AI_CHECK_MS = 30_000;
const log = (message: string) => console.log(`${new Date().toISOString()} ${message}`);

/** Jobs stay queued while the AI is off, instead of being claimed and failed. */
async function aiProblem(config: LeoConfig): Promise<string | null> {
  try {
    const response = await fetch(`${config.LEO_AI_BASE_URL.replace(/\/$/, '')}/models`, {
      headers: { authorization: `Bearer ${config.LEO_AI_KEY}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) {
      const { data = [] } = (await response.json()) as { data?: { id: string }[] };
      return data.some((model) => model.id === config.LEO_TEXT_MODEL)
        ? null
        : `The AI gateway has no model called "${config.LEO_TEXT_MODEL}". Fix LEO_TEXT_MODEL.`;
    }
    return response.status === 401
      ? 'The AI gateway refused LEO_AI_KEY.'
      : `The AI gateway answered HTTP ${response.status}.`;
  } catch {
    return `The AI gateway cannot be reached at ${config.LEO_AI_BASE_URL}.`;
  }
}

export async function runJob(config: LeoConfig, jobs: JobsClient, job: LeoJob): Promise<void> {
  const report = new Reporter(jobs, job.id);
  const started = Date.now();
  try {
    const result = await work(new Ai(config, report), report, job);
    await report.close();
    report.signal.throwIfAborted();
    await jobs.complete(job.id, result);
    log(`${job.id} done in ${Math.round((Date.now() - started) / 1000)} s`);
  } catch (error) {
    await report.close();
    if (error instanceof JobGone || report.signal.aborted) return log(`${job.id} was stopped`);
    const known = error instanceof WorkError || error instanceof AiUnavailable;
    if (!known) console.error(`${job.id} failed:`, error);
    const outcome = await jobs
      .fail(
        job.id,
        known ? (error as Error).message : 'The AI could not finish this work. Try again.',
        !(error instanceof WorkError),
      )
      .catch((failure: unknown) => {
        if (failure instanceof JobGone) return { status: 'stopped' };
        console.error(`${job.id}: could not report the failure.`, (failure as Error).message);
        return { status: 'unreported' };
      });
    log(`${job.id} ${outcome.status}: ${(error as Error).message.slice(0, 200)}`);
  }
}

async function check(config: LeoConfig): Promise<boolean> {
  const ai = await aiProblem(config);
  console.log(ai ? `AI gateway:  ${ai}` : 'AI gateway:  ok');
  let platform = 'ok';
  try {
    // A harmless request: this job id does not exist, so nothing is read or changed.
    await new JobsClient(config).progress('00000000-0000-4000-8000-000000000000');
  } catch (error) {
    if (!(error instanceof JobGone)) platform = (error as Error).message;
  }
  console.log(`Platform:    ${platform}`);
  return !ai && platform === 'ok';
}

async function run(config: LeoConfig) {
  const jobs = new JobsClient(config);
  let stopping = false;
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => {
      if (stopping) process.exit(1);
      stopping = true;
      log('Stopping after the current job. Press Ctrl+C again to stop now.');
    });
  log(`Leo is ready (${config.LEO_JOBS_ENV}).`);
  let wait = IDLE_MS;
  let lastProblem = '';
  let aiCheckedAt = 0;
  while (!stopping) {
    let problem: string | null = null;
    if (Date.now() - aiCheckedAt > AI_CHECK_MS) {
      problem = await aiProblem(config);
      aiCheckedAt = problem ? 0 : Date.now();
    }
    if (!problem)
      try {
        const { job } = await jobs.claim();
        if (lastProblem) log('Working again.');
        lastProblem = '';
        wait = IDLE_MS;
        if (job) {
          aiCheckedAt = 0;
          log(`${job.id} started: ${job.task?.kind ?? 'unknown'} (attempt ${job.attempt})`);
          await runJob(config, jobs, job);
          continue;
        }
      } catch (error) {
        if (!(error instanceof JobsError)) throw error;
        problem = error.message;
      }
    if (problem) {
      if (problem !== lastProblem) log(problem);
      lastProblem = problem;
      wait = Math.min(wait * 2, 60_000);
    }
    for (let left = wait; left > 0 && !stopping; left -= 500)
      await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

async function main() {
  const config = loadConfig();
  if (process.argv.includes('--check')) process.exitCode = (await check(config)) ? 0 : 1;
  else await run(config);
}
main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
