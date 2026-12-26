import assert from 'node:assert/strict';
import test from 'node:test';
import { chatCredits, estimateTokens } from './credit-rates';

test('Text costs 10 credits per 1,000 tokens in and 40 per 1,000 out', () => {
  assert.equal(chatCredits(1000, 0), 10);
  assert.equal(chatCredits(0, 1000), 40);
  assert.equal(chatCredits(3000, 3500), 170);
});

test('Every answer costs at least one credit, rounded up', () => {
  assert.equal(chatCredits(0, 0), 1);
  assert.equal(chatCredits(101, 0), 2);
});

test('Tokens are estimated at four characters each', () => {
  assert.equal(estimateTokens(4000), 1000);
  assert.equal(estimateTokens(1), 1);
});
