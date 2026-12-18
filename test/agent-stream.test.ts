import { expect, it } from 'vitest';
import { applyAgentReplyEvent, visibleAgentReply } from '../src/lib/agent-stream';
it('recovers missed live chunks from polling without joining fallback attempts', () => {
  const current = { taskId: 'run', attemptId: 'one', text: 'The ', sequence: 2, finished: false };
  expect(
    visibleAgentReply(current, 'run', { streamAttemptId: 'one', partialResponse: 'The heart' }),
  ).toBe('The heart');
  expect(
    visibleAgentReply(current, 'run', {
      streamAttemptId: 'old',
      partialResponse: 'Old provider text',
    }),
  ).toBe('The ');
  expect(visibleAgentReply(null, 'run', { partialResponse: 'Reloaded text' })).toBe(
    'Reloaded text',
  );
});
it('replays chunks, ignores duplicate event IDs and replaces a failed provider attempt', () => {
  let state = applyAgentReplyEvent(null, 'run', 1, { type: 'text-start', attemptId: 'first' });
  state = applyAgentReplyEvent(state, 'run', 2, {
    type: 'text-delta',
    attemptId: 'first',
    delta: 'Partial',
  });
  expect(
    applyAgentReplyEvent(state, 'run', 2, {
      type: 'text-delta',
      attemptId: 'first',
      delta: 'Partial',
    }),
  ).toBe(state);
  state = applyAgentReplyEvent(state, 'run', 3, { type: 'text-start', attemptId: 'fallback' });
  state = applyAgentReplyEvent(state, 'run', 4, {
    type: 'text-delta',
    attemptId: 'first',
    delta: 'stale',
  });
  state = applyAgentReplyEvent(state, 'run', 5, {
    type: 'text-delta',
    attemptId: 'fallback',
    delta: 'Final answer',
  });
  state = applyAgentReplyEvent(state, 'run', 6, { type: 'text-end', attemptId: 'fallback' });
  expect(state).toMatchObject({ text: 'Final answer', finished: true, sequence: 6 });
});
it('never mixes another run, unknown payloads or unbounded model data into the visible answer', () => {
  const state = applyAgentReplyEvent(null, 'run', 1, { type: 'text-start', attemptId: 'first' });
  expect(
    applyAgentReplyEvent(state, 'other', 2, {
      type: 'text-delta',
      attemptId: 'first',
      delta: 'wrong run',
    }),
  ).toBe(state);
  expect(
    applyAgentReplyEvent(state, 'run', 2, { type: 'usage', attemptId: 'first', delta: 'secret' }),
  ).toBe(state);
  expect(
    applyAgentReplyEvent(state, 'run', 2, {
      type: 'text-delta',
      attemptId: 'first',
      delta: 'x'.repeat(16001),
    }),
  ).toBe(state);
});
