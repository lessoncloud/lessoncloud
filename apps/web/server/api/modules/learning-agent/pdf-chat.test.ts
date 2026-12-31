import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

// Resolve the workspace's TypeScript exports through the same loader as the server.
const load = createRequire(import.meta.url);
const { lessonTurnRequestSchema } = load('@lessoncloud/types') as typeof import('@lessoncloud/types');
const { converse, lessonTurn } = load('./lesson-wizard') as typeof import('./lesson-wizard');

const input = lessonTurnRequestSchema.parse({
  stage: 'outline',
  brief: { topic: 'Stars', audience: 'Class 8', minutes: 40, language: 'en', format: 'presentation' },
  sourceIds: ['11111111-2222-4333-8444-555555555555'],
  message: 'What is the observatory called in the PDF?',
});

test('a PDF question keeps the slide format and returns the answer without replanning', () => {
  for (const message of [input.message, 'Summarise the attached PDF']) {
    const turn = lessonTurn({ ...input, message }, { reading: 'question', reply: 'Iris-481' });
    assert.equal(turn.action, 'reply');
    assert.deepEqual(turn.brief, input.brief);
    assert.equal(turn.reply, 'Iris-481');
  }
});

test('failed file chat cannot trigger an outline revision', async () => {
  const turn = await converse({ ...input, message: 'Summarise my PDF' }, null, 'Sample excerpt');
  assert.equal(turn.action, 'reply');
  assert.deepEqual(turn.brief, input.brief);
  assert.match(turn.reply, /try again/);
});

test('the planner accepts older clients and caps attached sources at 20', () => {
  assert.ok(lessonTurnRequestSchema.safeParse({ ...input, sourceIds: undefined }).success);
  assert.ok(!lessonTurnRequestSchema.safeParse({ ...input, sourceIds: Array(21).fill(input.sourceIds![0]) }).success);
});
