import assert from 'node:assert/strict';
import { test } from 'node:test';
import { historyDays, type DailyRun } from './service';

const run = (at: string): DailyRun => ({ at, failed: [], seconds: 1, did: { reminders: 0, refills: 0, plansEnded: 0, accountsClosed: 0 } });

test('a missed day is listed, and today only once its run is due', () => {
  const runs = [run('2026-12-30T03:10:00.000Z'), run('2026-12-28T03:10:00.000Z')];
  const days = (now: string) => historyDays(runs, Date.parse(now)).map((d) => `${d.day} ${d.runs.length}`);
  assert.deepEqual(days('2026-12-31T02:00:00Z'), ['2026-12-30 1', '2026-12-29 0', '2026-12-28 1']);
  assert.deepEqual(days('2026-12-31T06:00:00Z')[0], '2026-12-31 0');
  assert.deepEqual(historyDays([], Date.now()), []);
});
