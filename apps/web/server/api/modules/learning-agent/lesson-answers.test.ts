import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deckAnswer, quizAnswer } from './lesson-answers';

const question = { question: 'What is lava?', choices: ['Rock', 'Melted rock'], answer: 1, explanation: 'It melted.' };

test('one faulty question does not discard the others', () => {
  const read = quizAnswer.parse({ questions: [question, { ...question, choices: ['Only one'] }, { ...question, answer: '0' }, { ...question, answer: null }] });
  assert.deepEqual(read.questions.map((q) => q.answer), [1, 0]);
  assert.equal(quizAnswer.safeParse({ questions: [{}] }).success, false);
});

test('overlong slide text is cut at a word and unusable parts are left out', () => {
  const [slide] = deckAnswer.parse({
    slides: [{ question: 'word '.repeat(40), text: 'Fine', board: ['only one'] }],
  }).slides;
  assert.ok(slide!.question.length <= 120 && slide!.question.endsWith('word…'));
  assert.equal(slide!.text, 'Fine');
  assert.equal(slide!.board, undefined);
});
