import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobs, run } from './run.mjs';

test('a failed job is reported without its secret and the others still run', async () => {
  const seen = [];
  const lines = [];
  const fetcher = async (url, { headers, redirect }) => {
    seen.push([new URL(url).pathname, headers.Authorization, redirect]);
    return new Response('{}', { status: url.includes('newsletter') ? 404 : 200 });
  };
  const failed = await run(jobs({ CRON_SECRET: 'web-secret', ADMIN_CRON_SECRET: 'admin-secret' }), { fetcher, log: (line) => lines.push(line) });
  assert.equal(failed, 1);
  assert.deepEqual(seen, [
    ['/api/v1/internal/newsletter', 'Bearer web-secret', 'error'],
    ['/api/v1/internal/publish-reminders', 'Bearer web-secret', 'error'],
    ['/api/cron/checks', 'Bearer admin-secret', 'error'],
  ]);
  assert.ok(!lines.join().includes('secret differs') && !lines.join().includes('web-secret'));
});

test('nothing is called without a secret or over plain http', async () => {
  const fetcher = () => assert.fail('called');
  assert.equal(await run(jobs({}), { fetcher, log() {} }), 3);
  assert.throws(() => jobs({ WEB_ORIGIN: 'http://lessoncloud.app' }), /https/);
});
