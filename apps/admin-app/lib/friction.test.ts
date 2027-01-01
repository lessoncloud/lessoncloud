import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frictionSignals } from './friction';

test('only alert at the daily threshold for each signal', () => {
  assert.equal(frictionSignals({ signup: 2, pdf: 1, build: 1, grade: 2, unfinished: 2 }).some(s => s.flagged), false);
  assert.deepEqual(frictionSignals({ signup: 3, pdf: 2, build: 2, grade: 3, unfinished: 3 }).map(s => s.flagged),
    [true, true, true, true, true]);
  assert.equal(frictionSignals({}).some(s => s.flagged), false);
});
