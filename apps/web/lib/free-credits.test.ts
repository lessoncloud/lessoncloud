import assert from 'node:assert/strict';
import test from 'node:test';
import { creditBalance, FREE_CREDITS } from './free-credits';

test('Free grants and refills start at the same cap', () => {
  assert.deepEqual(creditBalance(FREE_CREDITS), {
    plan: 'Free', total: 200_000, remaining: 200_000, canRenew: false,
  });
});

test('Free renewal includes the threshold and exhausted accounts', () => {
  for (const remaining of [0, 1, 19_999, 20_000])
    assert.equal(creditBalance(remaining).canRenew, true);
  assert.equal(creditBalance(20_001).canRenew, false);
});

test('Invalid balances cannot trigger a renewal', () => {
  for (const value of [-1, 0.5, NaN]) assert.throws(() => creditBalance(value));
});

test('Rewards above the free allowance raise the total', () => {
  assert.deepEqual(creditBalance(205_000), {
    plan: 'Free', total: 205_000, remaining: 205_000, canRenew: false,
  });
});
