import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageEvent } from '../../../../lib/activity';
import { landing } from '../../../../lib/acquisition';
import { activityRoutes, batch, landingBody } from './routes';
import type { ApiApp } from '../../lib/router';

const account = 'b85ce31f-5118-4c2d-b576-e062d17dfb99';
const visit = '1c8b67ba-3e20-4ee5-ac0c-26a86460b560';
const body = { account, visit, seconds: 20, events: ['lesson_requested'] };

test('only bounded counters and known events can be submitted', () => {
  assert.ok(batch.safeParse(body).success);
  for (const override of [{ seconds: -1 }, { seconds: 61 }, { prompt: 'no' }, { visit: 'id' },
    { events: ['raw message'] }, { events: Array(21).fill('grade_requested') }]) {
    assert.ok(!batch.safeParse({ ...body, ...override }).success);
  }
  assert.equal(pageEvent('/workspace/drafts/private-id'), 'lesson_editor_opened');
  assert.equal(pageEvent('/workspace/settings'), undefined);
});

test('reject mismatched accounts, machine tokens and learners before database access', async () => {
  let handle!: (req: unknown) => Promise<unknown>;
  await activityRoutes({ post: (_path: string, _options: unknown, handler: typeof handle) => { handle = handler; } } as unknown as ApiApp);
  const p = { userId: account, authMethod: 'jwt', roles: ['Creator'], permissions: ['learning:manage'] };
  for (const change of [{ userId: visit }, { authMethod: 'apikey' }, { roles: ['Learner'] }, { readOnly: true }, { consent: 'waiting' }, { permissions: [] }]) {
    await assert.rejects(handle({ principal: { ...p, ...change }, body }), { statusCode: 403 });
  }
});

test('landing counts only use approved categories', () => {
  const url = new URL('https://lessoncloud.app/pricing?utm_medium=personal&utm_campaign=secret');
  const data = landing(url, 'https://www.google.com/search?q=private', 'Android Mobile Chrome/125');
  assert.deepEqual(data, { page: 'pricing', source: 'search', channel: 'other', device: 'mobile', browser: 'chrome' });
  assert.ok(landingBody.safeParse(data).success);
  assert.ok(!landingBody.safeParse({ ...data, email: 'private' }).success);
  assert.ok(!landingBody.safeParse({ ...data, source: 'raw.domain' }).success);
  assert.equal(landing(url, '', 'Googlebot'), undefined);
  url.pathname = '/workspace';
  assert.equal(landing(url, '', 'Safari'), undefined);
});
