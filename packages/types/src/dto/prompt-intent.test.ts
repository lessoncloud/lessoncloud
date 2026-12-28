import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lacksTopic, promptIntent, simulationRequest } from './lesson-wizard';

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

test('a request for a simulation goes to the Scene Builder', () => {
  for (const prompt of [
    'Build a simulation of a pendulum',
    'can you make a 3D animation of the water cycle?',
    'simulate projectile motion for class 11',
    'I want to build a simulation for the solar system',
    'Electric circuit simulation with a switch',
  ]) {
    check(prompt, 'simulation', true);
    assert.equal(simulationRequest(prompt)?.topic, true, prompt);
  }
  assert.equal(simulationRequest('build a simulation')?.topic, false);
  check('make a simulation of that', 'simulation', false);
  for (const prompt of ['What is a simulation?', 'How do simulations work?', 'Make a lesson with a simulation of gears', 'Volcanoes for class 8'])
    assert.equal(simulationRequest(prompt), null, prompt);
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

test('a class can be planned without a 3D model', async () => {
  const { fallbackOutline, outlineProblems, outlineRequestSchema } = await import('./lesson-wizard');
  const input = outlineRequestSchema.parse({
    prompt: 'Types of soil', format: 'presentation', audience: 'Class 7', minutes: 30, language: 'en', models: [],
  });
  const outline = fallbackOutline(input);
  assert.deepEqual(outline.sections.map((s) => s.role), ['hook', 'explore', 'flipped', 'check']);
  assert.deepEqual(outlineProblems(outline, 30, []), []);
  // With a model chosen, an explore section still has to name it.
  assert.ok(outlineProblems(outline, 30, ['private:x']).some((p) => /needs a 3D model/.test(p)));
});
