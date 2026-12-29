import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  lessonTurnRequestSchema, mergeBrief, nextLessonStep, ruleIntent, settleIntent,
} from './lesson-wizard';

const brief = mergeBrief(undefined, 'Human heart for Class 9, 45 minutes');

test('a finished lesson is rewritten only when a change is asked for', () => {
  const act = (message: string) => nextLessonStep('built', brief, brief, ruleIntent(message, 'built')).action;
  for (const m of ['Why is the quiz only five minutes?', 'Great', 'thanks!', 'Looks good'])
    assert.equal(act(m), 'reply', m);
  for (const m of ['Make the opener shorter', 'Can you add a question?', 'Swap the heart model'])
    assert.equal(act(m), 'revise_lesson', m);
});

test('the AI reading separates questions from changes but never starts a build', () => {
  assert.equal(settleIntent('revise', 'question', 'outline'), 'question');
  assert.equal(settleIntent('question', 'change', 'outline'), 'revise');
  assert.equal(settleIntent('question', 'change', 'built'), 'revise');
  assert.equal(settleIntent('details', 'search', 'models'), 'search');
  assert.equal(settleIntent('build', 'question', 'outline'), 'build');
  assert.equal(settleIntent('revise', null, 'outline'), 'revise');
  assert.equal(nextLessonStep('outline', brief, brief, 'question').action, 'reply');
});

test('turn requests without screen context still validate', () => {
  assert.ok(lessonTurnRequestSchema.safeParse({ message: 'Hi', stage: 'outline', brief }).success);
  assert.ok(!lessonTurnRequestSchema.safeParse({ message: 'Hi', stage: 'outline', context: { extra: 1 } }).success);
});
