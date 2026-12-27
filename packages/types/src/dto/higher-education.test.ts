import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flowBandFor, parseLessonPrompt } from './lesson-wizard';
import { flowSchema } from './presentation-flow';

test('reads college and university audiences from a request', () => {
  const cases: [string, string][] = [
    ['DNA replication for 2nd year B.Sc biology, 50 minutes', '2nd year B.Sc biology'],
    ['The cardiac cycle for 1st year MBBS students, 60 minutes', '1st year MBBS'],
    ['Thermodynamics for semester 3 mechanical, 50 min', 'Semester 3'],
    ['Protein folding for M.Sc students', 'M.Sc'],
    ['Teach enzyme kinetics to postgraduates', 'postgraduates'],
    ['Cell signalling for university students', 'University students'],
    ['Market structures for college students', 'College students'],
    ['Photosynthesis for Class 7, 40 minutes', 'Class 7'],
  ];
  for (const [prompt, audience] of cases) assert.equal(parseLessonPrompt(prompt).audience, audience, prompt);
});

test('puts college and university in the higher band, school classes in theirs', () => {
  assert.equal(flowBandFor('Class 7'), '6–8');
  assert.equal(flowBandFor('Grade 11'), '9–12');
  assert.equal(flowBandFor('Year 10'), '9–12');
  assert.equal(flowBandFor('Year 7'), '6–8');
  for (const a of ['1st year UG', 'Final year UG', 'Postgraduate', 'Semester 3', '2nd year B.Sc biology', '1st year MBBS', 'University students', 'Diploma'])
    assert.equal(flowBandFor(a), 'higher', a);
});

test('flows saved before the higher band still validate', () => {
  const base = { kind: 'visual', objective: 'Explain the cycle', subject: 'Biology' } as const;
  assert.ok(flowSchema.safeParse({ ...base, band: '6–8' }).success);
  assert.ok(flowSchema.safeParse({ ...base, band: '9–12' }).success);
  assert.ok(flowSchema.safeParse({ ...base, band: 'higher' }).success);
});
