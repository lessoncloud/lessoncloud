import { expect, it } from 'vitest';
import {
  needsLessonVisualChoice,
  illustrationSections,
  attachLessonIllustration,
} from '../../src/lib/types/lesson-workflow';
import { lessonTemplate } from '../../src/lib/types/dto/lesson-template';
const plan = () =>
  lessonTemplate({
    topic: 'Electric circuits',
    audience: 'Learners aged 13+',
    durationMinutes: 30,
    instructions: '',
    sourceIds: [],
  });
it('requires a 3D model even when a legacy image-only or text-only preference was saved', () => {
  expect(needsLessonVisualChoice({})).toBe(true);
  expect(needsLessonVisualChoice({ visualPreference: 'model' })).toBe(true);
  expect(needsLessonVisualChoice({ model: { id: 'selected' } })).toBe(false);
  expect(needsLessonVisualChoice({ visualPreference: 'none' })).toBe(true);
  expect(needsLessonVisualChoice({ visualPreference: 'illustrations' })).toBe(true);
  expect(
    needsLessonVisualChoice({
      visualPreference: 'illustrations',
      allowIllustrationsOnly: true,
    }),
  ).toBe(false);
  expect(
    needsLessonVisualChoice({
      selectedModels: [{ reference: 'private:11111111-1111-4111-8111-111111111111' }],
    }),
  ).toBe(false);
});
it('attaches a private illustration while preserving quiz and model activities', () => {
  const original = plan(),
    section = illustrationSections(original)[0]!,
    sourceId = '13be9f82-c828-4d5e-8ce4-83dcdbe99658';
  const updated = attachLessonIllustration(original, section.id, sourceId);
  expect(updated.sourceIds).toContain(sourceId);
  expect(updated.sections.find((s) => s.id === section.id)?.activity?.reviewed).toBe(false);
  expect(updated.sections.find((s) => s.kind === 'quiz')).toEqual(
    original.sections.find((s) => s.kind === 'quiz'),
  );
  expect(() =>
    attachLessonIllustration(
      original,
      original.sections.find((s) => s.kind === 'quiz')!.id,
      sourceId,
    ),
  ).toThrow();
});
