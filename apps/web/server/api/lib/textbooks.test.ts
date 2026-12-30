import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// Loaded like in model-storage.test.ts: tsx cannot see the named exports of @lessoncloud/types otherwise.
const { textbookSearch } = createRequire(import.meta.url)('./textbooks') as typeof import('./textbooks');

const lesson = { topic: 'Irrigation', request: 'Teach irrigation', audience: 'Class 10', language: 'en' };

test('a school lesson looks in the books of its class and country', () => {
  assert.deepEqual(textbookSearch(lesson), { query: 'Irrigation', class: '10', country: 'India', limit: 5 });
  assert.equal(textbookSearch({ ...lesson, audience: 'Grade 9–10' })?.class, '9-10');
  assert.equal(textbookSearch({ ...lesson, language: 'id' })?.country, 'Indonesia');
});

test('board, subject and chapter come from the plan, or else from the request', () => {
  const request = 'Class 6 Science (CBSE), Chapter 4: "Exploring Magnets"';
  const found = textbookSearch({ ...lesson, topic: 'Magnets around us', audience: 'Class 6', request });
  assert.deepEqual(found, {
    query: 'Exploring Magnets: Magnets around us', class: '6', board: 'CBSE', subject: 'Science', limit: 5,
  });
  assert.equal(textbookSearch({ ...lesson, curriculum: { board: 'ICSE' }, subject: 'Biology' })?.board, 'ICSE');
  assert.equal(textbookSearch({ ...lesson, curriculum: { board: 'ICSE' }, subject: 'Biology' })?.subject, 'Biology');
});

test('a narrower focus is looked up together with what the teacher asked for', () => {
  const asked = 'Methods of irrigation';
  assert.equal(textbookSearch({ ...lesson, asked, topic: 'Drip irrigation' })?.query, 'Methods of irrigation: Drip irrigation');
  assert.equal(textbookSearch({ ...lesson, asked, topic: asked })?.query, asked);
});

test('college and general lessons do not use school books', () => {
  for (const audience of ['1st year UG', '2nd year engineering', 'Learners aged 13+', 'Class 40'])
    assert.equal(textbookSearch({ ...lesson, audience }), undefined);
});

test('the teaching profile gives the board when the lesson names none', () => {
  const teacher = { board: 'icse', country: 'IN' };
  assert.equal(textbookSearch({ ...lesson, teacher })?.board, 'ICSE');
  assert.equal(textbookSearch({ ...lesson, audience: 'Class 12', teacher })?.board, 'ISC');
  assert.equal(textbookSearch({ ...lesson, request: 'Irrigation for CBSE Class 10', teacher })?.board, 'CBSE');
  assert.equal(textbookSearch({ ...lesson, curriculum: { textbook: 'NCERT' }, teacher })?.board, 'CBSE');
  const abroad = textbookSearch({ ...lesson, teacher: { board: 'national', country: 'MY' } });
  assert.deepEqual([abroad?.board, abroad?.country], [undefined, 'Malaysia']);
});
