import assert from 'node:assert/strict';
import test from 'node:test';
import { answerError, dayTwo, frames, recallKey, sessions, type Answer } from './academy';

test('the v1 pathway matches the trainer deck and both six-hour days', () => {
  assert.equal(frames.length, 44);
  assert.equal(sessions.length, 14);
  assert.equal(sessions[7][0], dayTwo);
  for (const day of [sessions.slice(0, 7), sessions.slice(7)]) {
    assert.equal(day.reduce((sum, s) => sum + s[2], 0), 360);
  }
  assert.equal(frames[28]?.activity, 'recall');
  assert.equal(frames[42]?.activity, 'recall');
});

test('each step accepts a complete answer within the API limits', () => {
  for (const f of frames) {
    const a: Answer = {
      text: f.fields?.map(label => label === 'Planned teaching date' ? '2027-01-21' : 'Practice') ?? [],
      checked: f.checks?.map(() => true) ?? [],
      values: f.activity === 'recall' ? recallKey : f.activity === 'sort'
        ? ['Teach-back', 'Check', 'Hook', 'Explore'] : f.activity === 'plan'
        ? ['40', '5', '20', '10', '5'] : f.choices ? [f.choices[0]!] : [],
    };
    assert.ok(Object.values(a).every(list => list.length <= 8));
    assert.equal(answerError(f, a), null, f.title);
    if (f.fields || f.checks || f.choices || ['recall', 'sort', 'plan'].includes(f.activity ?? '')) {
      assert.ok(answerError(f, {text: [], checked: [], values: []}), f.title);
    }
  }
});

test('certificate requires both completion and sharing acknowledgement', () => {
  for (const checked of [[true, false], [false, true]]) {
    assert.ok(answerError(frames[43]!, { text: [], values: [], checked }));
  }
});
