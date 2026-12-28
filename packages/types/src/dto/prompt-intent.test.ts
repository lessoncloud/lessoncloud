import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lacksTopic, promptIntent } from './lesson-wizard';

const check = (prompt: string, intent: string, sure: boolean) =>
  assert.deepEqual(promptIntent(prompt), { intent, sure }, prompt);

test('a plain lesson request needs no AI to recognise it', () => {
  for (const prompt of [
    'Human heart for Class 9, 45 minutes',
    'Volcanoes for class 8',
    'Make a lesson on photosynthesis',
    'Can you create a presentation about the water cycle?',
    'Teach fractions with pizza',
  ])
    check(prompt, 'lesson', true);
});

test('a lesson request without a topic is noticed, so Leo asks instead of guessing', () => {
  for (const prompt of ['create a lesson', 'Make a new lesson for class 8', 'I want to teach a 40 minute class', 'plan a presentation'])
    assert.equal(lacksTopic(prompt), true, prompt);
  for (const prompt of ['Photosynthesis', 'Create a lesson on light', 'Volcanoes for class 8', 'कक्षा 8 के लिए ज्वालामुखी पर पाठ', 'Make a class on class struggle'])
    assert.equal(lacksTopic(prompt), false, prompt);
  check('create a lesson', 'lesson', false);
});

test('greetings are answered at once', () => {
  for (const prompt of ['hi', 'Hello Leo!', 'thank you', 'good morning']) check(prompt, 'chat', true);
});

test('questions are never taken for a lesson request', () => {
  for (const prompt of [
    'what is photosynthesis?',
    'What is photosynthesis for class 7?',
    'How do I make a lesson fun?',
    'explain gravity',
  ])
    assert.notDeepEqual(promptIntent(prompt), { intent: 'lesson', sure: true }, prompt);
  check('what is photosynthesis?', 'chat', false);
});

test('a request that points back is left to the AI, which sees the conversation', () => {
  check('make a lesson on that for class 7', 'lesson', false);
});
