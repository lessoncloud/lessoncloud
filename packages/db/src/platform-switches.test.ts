import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FEATURES, MAINTENANCE_MESSAGE, readSwitches } from './platform-switches';

test('no rows means everything is on', () => {
  const state = readSwitches([]);
  assert.equal(state.maintenance, null);
  assert.equal(state.paused.size, 0);
});

test('maintenance uses the written message, or the standard one, and reads the time as UTC', () => {
  assert.deepEqual(readSwitches([['maintenance', null, '2026-12-31 14:30:00.000']]).maintenance, {
    message: MAINTENANCE_MESSAGE,
    expectedEnd: '2026-12-31T14:30:00.000Z',
  });
  assert.deepEqual(readSwitches([['maintenance', 'Back soon', null]]).maintenance, { message: 'Back soon', expectedEnd: null });
});

test('an unknown key is ignored', () => {
  const { paused } = readSwitches([['signup', null, null], ['uploads', 'Not today', null], ['toString', null, null], ['gone', null, null]]);
  assert.deepEqual([...paused], [['signup', FEATURES.signup.message], ['uploads', 'Not today']]);
});
