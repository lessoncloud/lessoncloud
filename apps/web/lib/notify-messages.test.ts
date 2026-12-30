import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freshUpdates, inboxMessages, jobMessage, type WatchedJob } from './notify-messages';

const job: WatchedJob = { id: 't1', kind: 'lesson', title: 'Volcanoes', from: '/workspace/create?session=s1', at: 0 };
test('finished work says what happened and where to open it', () => {
  assert.equal(jobMessage(job, { status: 'active' }), null);
  assert.deepEqual(jobMessage(job, { status: 'completed', result: { planId: 'p1' } }), { title: 'Your lesson is ready', body: '“Volcanoes”', href: '/workspace/drafts/p1' });
  // Completed without a lesson is a failure for a build, but not for an answer.
  assert.equal(jobMessage(job, { status: 'completed', result: {} })!.title, 'Your lesson wasn’t finished');
  assert.equal(jobMessage({ ...job, kind: 'leo' }, { status: 'completed', result: {} })!.title, 'Leo has answered');
  assert.deepEqual(jobMessage(job, { status: 'expired' })!.href, job.from);
  for (const status of ['cancelled', 'completed']) assert.equal(jobMessage(job, { status, result: { cancelled: true } as never }), null);
});
test('only updates after the last look are shown', () => {
  const item = (id: string, createdAt: string, payload = {}) => ({ id, type: 'x', payload, createdAt });
  const items = [item('b', '2026-12-30T10:00:00.000Z', { title: 'B', href: 'https://evil.example/' }), item('a', '2026-12-30T09:00:00.000Z', { title: 'A', href: '/workspace/pioneers' })];
  const first = freshUpdates(items, null);
  assert.deepEqual([first.fresh.length, first.seen], [0, items[0]!.createdAt]);
  assert.equal(freshUpdates([], null).seen, '');
  assert.deepEqual(freshUpdates(items, '').fresh.map((i) => i.id), ['a', 'b']);
  assert.deepEqual(inboxMessages(freshUpdates(items, items[1]!.createdAt).fresh).map((m) => [m.title, m.href]), [['B', '/workspace/notifications']]);
  assert.equal(inboxMessages(Array.from({ length: 4 }, (_, i) => item(`${i}`, 'x'))).length, 1);
});
