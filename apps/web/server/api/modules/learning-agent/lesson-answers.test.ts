import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deckAnswer, quizAnswer, readAnswer } from './lesson-answers';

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

test('questions inside a larger answer are used, not asked for again', () => {
  const question = { question: 'Which soil drains fastest?', choices: ['Clay', 'Sand'], answer: 1, explanation: 'Large gaps.' };
  const wrapped = { lesson_plan: { title: 'Soil', assessment_questions: [{ objective_index: 2, ...question }] } };
  assert.deepEqual(readAnswer(quizAnswer, wrapped)?.questions, [{ objectiveIndex: 2, ...question }]);
  assert.equal(readAnswer(quizAnswer, { questions: [question] })?.questions.length, 1);
  assert.equal(readAnswer(quizAnswer, { lesson_plan: { title: 'Soil' } }), null);
});

test('a slide label that is too long is dropped, not cut', () => {
  const parse = (label: unknown) => deckAnswer.parse({ slides: [{ question: 'Why do gears turn?', label }] }).slides[0]!.label;
  assert.equal(parse('Meshing teeth'), 'Meshing teeth');
  assert.equal(parse('A very long label that goes on and on'), undefined);
  assert.equal(parse(3), undefined);
});
