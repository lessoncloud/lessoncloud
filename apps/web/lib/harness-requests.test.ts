import assert from 'node:assert/strict';
import { test } from 'node:test';
import { harnessRequests, type AiCall, type Build } from './harness-requests';
import type { TraceState } from './harness-trace';

const T = Date.parse('2026-12-28T10:00:00.000Z');
const at = (s: number) => new Date(T + s * 1000).toISOString();
let n = 0;
const call = (feature: string, from: number, to: number, extra: Partial<AiCall> = {}): AiCall => ({
  id: `c${n++}`, feature, status: 'completed', error: null, createdAt: at(from), startedAt: at(from + 0.2),
  finishedAt: at(to), step: null, label: null, run: null, tokensIn: null, tokensOut: null, charsOut: 400, ...extra,
});
const none: TraceState = { turns: [], events: [], step: 1, taskId: '' };

test('a build owns its calls, and calls made together are one earlier request', () => {
  const build: Build = {
    id: 'b1', title: 'Volcanoes', status: 'completed', error: null, createdAt: at(100), updatedAt: at(200), progress: [],
  };
  const list = harnessRequests(
    none,
    [
      call('lesson_focus', 0, 2), call('model_plan', 0.1, 1),
      call('lesson_writer', 101, 110, { run: 'b1', step: 'slides', label: 'Lava' }),
      call('lesson_writer', 120, 130), call('lesson_writer', 150, 160, { run: 'other' }),
    ],
    [build], T + 300_000,
  );
  assert.deepEqual(list.map((r) => [r.kind, r.rows.length]), [['earlier', 1], ['build', 2], ['earlier', 2]]);
  assert.equal(list[1]!.rows[0]!.node, 'slides');
  assert.equal(list[2]!.title, 'Suggest goals + Plan 3D models');
});

test('a message is matched to the AI call it made, and rules are named as rules', () => {
  const trace: TraceState = {
    ...none,
    turns: [{ id: 1, message: 'hi', at: T }, { id: 2, message: 'what is lava?', at: T + 5000 }],
    events: [
      { id: 3, turn: 1, node: 'router', status: 'fallback', startedAt: T, endedAt: T },
      { id: 4, turn: 2, node: 'router', status: 'done', startedAt: T + 5000, endedAt: T + 8000 },
    ],
  };
  const list = harnessRequests(trace, [call('home_intent', 5.5, 7)], [], T + 60_000);
  assert.deepEqual(list.map((r) => [r.title, r.outcome]), [['what is lava?', 'done'], ['hi', 'rules']]);
  assert.ok(list[0]!.rows[0]!.ai);
  assert.match(list[1]!.finding, /No AI/);
});

test('a slow AI service and a stopped build are pointed out', () => {
  const fast = Array.from({ length: 9 }, (_, i) => call('home_intent', i * 10, i * 10 + 1.2));
  const slow = call('lesson_outline', 200, 240.2);
  const stopped: Build = {
    id: 'b2', title: null, status: 'expired', error: 'This work stopped without finishing.', createdAt: at(300), updatedAt: at(310), progress: [],
  };
  const list = harnessRequests(none, [...fast, slow], [stopped], T + 400_000);
  assert.equal(list[0]!.outcome, 'failed');
  assert.match(list[0]!.finding, /stopped/);
  assert.match(list[1]!.finding, /AI service was slow/);
});
