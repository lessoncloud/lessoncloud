import assert from 'node:assert/strict';
import test from 'node:test';
import { isNewYear } from './new-year';

test('the New Year wish shows through 15 January in India and then stops', () => {
  assert.equal(isNewYear(Date.parse('2027-01-01T00:00:00+05:30')), true);
  assert.equal(isNewYear(Date.parse('2027-01-15T23:59:59+05:30')), true);
  assert.equal(isNewYear(Date.parse('2027-01-16T00:00:00+05:30')), false);
});
