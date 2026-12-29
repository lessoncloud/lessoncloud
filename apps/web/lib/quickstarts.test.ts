import assert from 'node:assert/strict';
import test from 'node:test';
import { flowBandFor, parseLessonPrompt, promptIntent } from '../../../packages/types/src/dto/lesson-wizard';
import { orderQuickstarts, QUICKSTART_TEMPLATES, quickstartLevels } from './quickstarts';

test('each template starts at once, at its own level', () => {
  assert.equal(new Set(QUICKSTART_TEMPLATES.map((t) => t.slug)).size, 50);
  for (const t of QUICKSTART_TEMPLATES) {
    const simulation = t.subject === '3D Studio';
    assert.deepEqual(promptIntent(t.prompt), { intent: simulation ? 'simulation' : 'lesson', sure: true }, t.slug);
    if (!simulation) assert.equal(flowBandFor(parseLessonPrompt(t.prompt).audience), { middle: '6–8', upper: '9–12', higher: 'higher' }[t.level], t.slug);
  }
});
test('levels follow the teaching profile', () => {
  assert.deepEqual(quickstartLevels({ institution: 'university' }), ['higher']);
  assert.deepEqual(quickstartLevels({ role: 'lecturer' }), ['higher']);
  assert.deepEqual(quickstartLevels({ institution: 'school' }), ['middle', 'upper']);
  assert.deepEqual(quickstartLevels({ institution: 'college', grades: ['11', 'ug1'] }), ['upper', 'higher']);
  assert.equal(quickstartLevels({}), null);
  assert.ok(orderQuickstarts(['higher']).every((t) => t.level === 'higher'));
});
test('the order follows the seed, and own subjects come first', () => {
  const slugs = (seed: number) => orderQuickstarts(null, [], seed).map((t) => t.slug).join();
  assert.equal(slugs(0.3), slugs(0.3));
  assert.notEqual(slugs(0.3), slugs(0.7));
  assert.equal(orderQuickstarts(null, ['medicine'], 0.5)[0]!.subject.match(/Medicine|Biochemistry/)?.length, 1);
});
