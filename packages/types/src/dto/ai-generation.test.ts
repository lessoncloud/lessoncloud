import assert from 'node:assert/strict';
import test from 'node:test';
import { LESSON_CONTENT_GENERATION_VERSION } from './ai-generation';
import { lessonPlanRequestSchema, lessonPlanSchema } from './lesson-plan';
import { lessonTemplate } from './lesson-template';

test('legacy lesson plans remain readable and generated plans retain provenance', () => {
  const base = lessonTemplate(lessonPlanRequestSchema.parse({
    topic: 'Solar system',
    audience: 'Class 6',
    durationMinutes: 30,
  }));
  const legacy = lessonPlanSchema.parse(JSON.parse(JSON.stringify(base)));
  assert.equal(legacy.generationProvenance, undefined);

  const provenance = {
    ...LESSON_CONTENT_GENERATION_VERSION,
    generatedAt: '2026-12-25T00:00:00.000Z',
  };
  const versioned = lessonPlanSchema.parse({ ...base, generationProvenance: provenance });
  assert.deepEqual(versioned.generationProvenance, provenance);
  assert.throws(() => lessonPlanSchema.parse({
    ...base,
    generationProvenance: { ...provenance, promptSetVersion: 'current' },
  }));
});
