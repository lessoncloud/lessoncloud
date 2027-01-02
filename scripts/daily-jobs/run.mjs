/**
 * The daily jobs, as a Railway service with a schedule (README.md here). It asks the web app and the admin portal to
 * do the work, one after the other, then exits: Railway skips the next run while this one is still going.
 *
 * `node run.mjs --check` prints what would be called, without calling it.
 */
import { pathToFileURL } from 'node:url';

export function jobs(env) {
  const web = env.WEB_ORIGIN || 'https://lessoncloud.app';
  const admin = env.ADMIN_ORIGIN || 'https://admin.lessoncloud.app';
  const list = [
    { name: 'Newsletter', url: `${web}/api/v1/internal/newsletter`, secret: env.CRON_SECRET, setting: 'CRON_SECRET' },
    { name: 'Daily job', url: `${web}/api/v1/internal/publish-reminders`, secret: env.CRON_SECRET, setting: 'CRON_SECRET' },
    // Last: it checks that the daily job finished.
    { name: 'Admin checks', url: `${admin}/api/cron/checks`, secret: env.ADMIN_CRON_SECRET || env.CRON_SECRET, setting: 'ADMIN_CRON_SECRET' },
  ];
  for (const { url } of list) if (!url.startsWith('https://')) throw new Error(`${url} must use https`);
  return list;
}

/** Returns null when it worked, otherwise what went wrong. Never includes the secret. */
export async function call({ url, secret, setting }, fetcher = fetch) {
  if (!secret) return `${setting} is not set`;
  try {
    const answer = await fetcher(url, {
      headers: { Authorization: `Bearer ${secret}`, Accept: 'application/json' },
      // A redirect could carry the secret to another address.
      redirect: 'error',
      signal: AbortSignal.timeout(290_000),
    });
    await answer.body?.cancel();
    if (answer.ok) return null;
    return answer.status === 404 ? `refused (404): ${setting} differs from CRON_SECRET on that service` : `answered ${answer.status}`;
  } catch (error) {
    return `could not be reached (${error.cause?.code ?? error.name})`;
  }
}

export async function run(list, { fetcher = fetch, log = console.log } = {}) {
  let failed = 0;
  for (const job of list) {
    const problem = await call(job, fetcher);
    if (problem) failed++;
    log(`${problem ? 'FAILED' : 'OK'} ${job.name}${problem ? `: ${problem}` : ''}`);
  }
  return failed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const list = jobs(process.env);
  if (process.argv.includes('--check')) for (const { name, url, secret } of list) console.log(`${name}: ${url} (secret ${secret ? 'set' : 'MISSING'})`);
  // A failed run shows as failed in Railway.
  else process.exit((await run(list)) ? 1 : 0);
}
