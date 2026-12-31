import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cohorts, institutionHealth, percent, WEEKS, weekOf } from './analytics';

test('weeks start on Monday, in UTC', () => {
  assert.equal(weekOf(Date.parse('2026-12-31T23:59:00Z')), '2026-12-28');
  assert.equal(weekOf(Date.parse('2026-12-28T00:00:00Z')), '2026-12-28');
  assert.equal(weekOf(Date.parse('2027-01-03T23:00:00Z')), '2026-12-28');
});

test('a week that has not come yet is not a zero', () => {
  const list = cohorts([{ week: '2026-12-21', n: 4 }], [{ week: '2026-12-21', after: 0, n: 4 }], Date.parse('2026-12-31T10:00:00Z'));
  assert.equal(list.length, WEEKS);
  assert.deepEqual([list[0]!.week, list[0]!.joined, list[0]!.active.slice(0, 2)], ['2026-12-28', 0, [0, null]]);
  assert.deepEqual([list[1]!.joined, list[1]!.active.slice(0, 3)], [4, [4, 0, null]]);
});

test('institution health', () => {
  const now = Date.parse('2026-12-31T00:00:00Z');
  const at = (members: number, active: number, createdAt = '2026-01-01T00:00:00Z', status = 'active') => institutionHealth({ members, active, createdAt, status }, now);
  assert.equal(at(8, 2), 'active');
  assert.equal(at(9, 2), 'fading');
  assert.equal(at(9, 0), 'quiet');
  assert.equal(at(1, 0, '2026-12-25T00:00:00Z'), 'new');
  assert.equal(at(8, 8, undefined, 'suspended'), 'suspended');
});

test('percentages', () => assert.deepEqual([percent(1, 3), percent(1, 1000), percent(0, 5), percent(0, 0)], ['33%', '<1%', '0%', '—']));
