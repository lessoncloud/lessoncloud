import assert from 'node:assert/strict';
import { test } from 'node:test';
import { confirmedPoints, distinctPoints, letteredPoints, partPointsSchema, pictureMarksSchema, picturePlanSchema, placedLabels, usablePlan } from './learning-picture';
import { pageList, textbookReferences } from './lesson-references';

const plan = picturePlanSchema.parse({
  n: '2', kind: 'parts', scene: 'A cutaway of a drip system with a tank, a filter and pipes over dark soil.', alt: 'A drip system',
  labels: ['Tank', 'Filter', 'Main pipe', 'Lateral', 'Emitter'].map((name) => ({ name, note: 'n', look: 'l' })), caption: 'Water moves.',
});

test('a part keeps its label only when a blind look finds it under its own point', () => {
  const names = plan.labels.map((l) => l.name);
  assert.deepEqual(partPointsSchema(names, [3, 5]).parse({ points: [[10, 20], [30, 40]] }), [{ n: 3, x: 0.01, y: 0.02 }, { n: 5, x: 0.03, y: 0.04 }]);
  const { points } = { points: partPointsSchema(names, [1, 2, 3, 4, 5]).parse({ points: [
    { n: 'tank', point_2d: [86, 359] }, { n: '2', x: 197, y: 468 }, { n: 3, point_2d: [352, 608] }, { n: 4, point_2d: [353, 609] },
    { n: 5, point_2d: [1700, 5] }, [1, 2], { n: 9, x: 5, y: 5 }] }) };
  const distinct = distinctPoints(plan, points);
  assert.deepEqual(distinct.map((p) => p.n), [1, 2, 3]);
  assert.deepEqual(distinctPoints(plan, [{ n: 4, x: 0.5, y: 0.6 }, { n: 1, x: 0.9, y: 0.9 }], distinct).map((p) => p.n), [4]);
  assert.deepEqual(letteredPoints(distinct).map((m) => m.letter + m.point.n), ['A3', 'B2', 'C1']);
  // C is on the tank as it should be, B was not answered, A is really on the emitter.
  const seen = confirmedPoints(distinct, pictureMarksSchema.parse({ marks: [{ letter: 'a', on: 5 }, { letter: 'C', on: '1' }, 'junk'] }));
  assert.deepEqual(placedLabels(plan, seen), [{ name: 'Tank', note: 'n', x: 0.086, y: 0.359 }]);
  assert.deepEqual(placedLabels(plan, []), []);
});

test('panels are labelled by their place, and a plan without labels is not drawn', () => {
  const steps = { ...plan, kind: 'steps' as const, labels: plan.labels.slice(0, 4) };
  assert.deepEqual(placedLabels(steps, []).map((l) => l.x), [0.125, 0.375, 0.625, 0.875]);
  assert.equal(usablePlan(steps), true);
  assert.equal(usablePlan({ ...plan, labels: [] }), false);
});

test('textbook pages are merged by book and unreadable reports are ignored', () => {
  const refs = textbookReferences(
    [
      { books: [{ title: 'Science', pages: [14, 12] }], board: 'CBSE', class: '10' },
      { books: [{ title: 'Science', pages: [13, 12, -1] }, { title: 'Biology' }], board: 'CBSE', class: '10' },
      { books: 'refused' }, { books: undefined }, { books: [] },
    ],
    [{ kind: 'textbook', title: 'Science', board: 'CBSE', class: '10', pages: [20] }, { kind: 'model', title: 'Leaf' }],
  );
  assert.deepEqual(refs, [
    { kind: 'textbook', title: 'Science', board: 'CBSE', class: '10', pages: [12, 13, 14, 20] },
    { kind: 'textbook', title: 'Biology', board: 'CBSE', class: '10', pages: [] },
  ]);
  assert.equal(pageList([12, 13, 14, 20, 22, 21, 30, 31]), '12–14, 20–22, 30, 31');
});
