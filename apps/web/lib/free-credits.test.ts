import assert from 'node:assert/strict';
import test from 'node:test';
import { creditBalance, PLANS, isPlan } from './free-credits';
import { creationEstimate } from './credit-rates';

test('monthly USD plan allowances and estimates use one shared budget', () => {
  assert.deepEqual(
    Object.values(PLANS).map((p) => [p.usd, p.tokens, p.teams]),
    [
      [0, 20000, false],
      [5, 200000, false],
      [15, 500000, true],
    ],
  );
  assert.deepEqual(
    Object.values(PLANS).map((p) => creationEstimate(p.tokens)),
    [
      { lessons: 13, scenes: 44 },
      { lessons: 133, scenes: 444 },
      { lessons: 333, scenes: 1111 },
    ],
  );
  assert.deepEqual(creationEstimate(20000, 75), { lessons: 10, scenes: 11 });
  assert.deepEqual(creationEstimate(20000, 100), { lessons: 13, scenes: 0 });
  assert.deepEqual(creationEstimate(20000, 0), { lessons: 0, scenes: 44 });
  assert.equal(isPlan('constructor'), false);
});

test('no on-demand renewal or balance clawback', () => {
  assert.equal(creditBalance(0).canRenew, false);
  assert.equal(creditBalance(205000).total, 205000);
  assert.equal(creditBalance(10, 'pro').total, 500000);
  for (const value of [-1, 0.5, NaN]) assert.throws(() => creditBalance(value));
});
