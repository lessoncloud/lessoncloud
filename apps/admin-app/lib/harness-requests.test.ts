import assert from 'node:assert/strict';
import { test } from 'node:test';
import { harnessRequests, type AiCall, type Build } from './harness-requests';

const T = Date.parse('2026-12-28T10:00:00.000Z');
const at = (s: number) => new Date(T + s * 1000).toISOString();
let n = 0;
const call = (feature: string, from: number, to: number, extra: Partial<AiCall> = {}): AiCall => ({
  id: `c${n++}`, person: 1, feature, status: 'completed', error: null, createdAt: at(from), startedAt: at(from + 0.2),
  finishedAt: at(to), step: null, label: null, run: null, tokensIn: null, tokensOut: null, charsOut: 400, ...extra,
});

test('a build owns its calls, and calls made together are one request', () => {
  const build: Build = {
    id: 'b1', person: 1, title: 'Volcanoes', status: 'completed', error: null, createdAt: at(100), updatedAt: at(200), progress: [],
  };
  const list = harnessRequests(
    [
      call('lesson_focus', 0, 2), call('model_plan', 0.1, 1),
      call('lesson_writer', 101, 110, { run: 'b1', step: 'slides', label: 'Lava' }),
      call('lesson_writer', 120, 130), call('lesson_writer', 150, 160, { run: 'other' }),
    ],
    [build], T + 300_000,
  );
  assert.deepEqual(list.map((r) => [r.kind, r.rows.length]), [['calls', 1], ['build', 2], ['calls', 2]]);
  assert.equal(list[1]!.rows[0]!.node, 'slides');
  assert.equal(list[2]!.title, 'Suggest goals + Plan 3D models');
});

test('calls two people made at the same moment stay apart', () => {
  const list = harnessRequests([call('lesson_focus', 0, 2), call('model_plan', 0.1, 1, { person: 2 })], [], T + 60_000);
  assert.deepEqual(list.map((r) => [r.person, r.title]), [[2, 'Plan 3D models'], [1, 'Suggest goals']]);
});

test('a slow AI service and a stopped build are pointed out', () => {
  const fast = Array.from({ length: 9 }, (_, i) => call('home_intent', i * 10, i * 10 + 1.2));
  const slow = call('lesson_outline', 200, 240.2);
  const stopped: Build = {
    id: 'b2', person: 1, title: null, status: 'expired', error: 'This work stopped without finishing.', createdAt: at(300), updatedAt: at(310), progress: [],
  };
  const list = harnessRequests([...fast, slow], [stopped], T + 400_000);
  assert.equal(list[0]!.outcome, 'failed');
  assert.match(list[0]!.finding, /stopped/);
  assert.match(list[1]!.finding, /AI service was slow/);
});

test('a call says which textbook pages it used, or that none fitted', () => {
  const library = { class: '10', board: 'CBSE' };
  const list = harnessRequests(
    [
      call('lesson_outline', 0, 5, { library, books: [{ title: 'Agriculture', pages: [42] }, { title: 'Agriculture', pages: [41, 42] }] }),
      call('lesson_outline', 20, 25, { library, books: [] }),
      call('lesson_outline', 40, 45, { library, books: 'refused' }),
      call('lesson_outline', 60, 65, { library }),
      call('lesson_outline', 80, 85),
    ],
    [], T + 100_000,
  );
  const notes = list.map((r) => r.rows[0]!.note.split(', 83 ')[0]).reverse();
  assert.deepEqual(notes.slice(0, 4), [
    'used Agriculture p. 41, 42', 'nothing in CBSE books, Class 10 fitted',
    'the AI service refused the textbook search', 'asked for CBSE books, Class 10, but the worker did not report a search',
  ]);
  assert.equal(list[0]!.rows[0]!.library, undefined);
});
