import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  annotationStudioDocumentSchema,
  lessonTemplate,
  lessonPlanSchema,
  learnerLessonPlan,
} from '@void-space/types';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AnnotationStudioFrame } from '../src/components/annotation-studio-frame';
const raw = JSON.parse(
  readFileSync(new URL('../../../test-fixtures/annotation-studio.json', import.meta.url), 'utf8'),
);
it('round-trips effects, mesh attachment, explanations and practice quiz targets', () => {
  const doc = annotationStudioDocumentSchema.parse(raw);
  expect(doc.annotations[0]?.visual_effect).toBe('pulse');
  expect(doc.translations[0]?.body).toContain('piston');
  expect(doc.quizQuestions[0]?.annotation_id).toBe(doc.annotations[0]?.id);
  expect(annotationStudioDocumentSchema.parse(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
});
it('rejects cross-scene labels, foreign quiz targets and oversized documents', () => {
  const other = '00000000-0000-4000-8000-000000000001';
  expect(
    annotationStudioDocumentSchema.safeParse({
      ...raw,
      annotations: [{ ...raw.annotations[0], scene_id: other }],
    }).success,
  ).toBe(false);
  expect(
    annotationStudioDocumentSchema.safeParse({
      ...raw,
      quizQuestions: [{ ...raw.quizQuestions[0], annotation_id: other }],
    }).success,
  ).toBe(false);
  expect(
    annotationStudioDocumentSchema.safeParse({
      ...raw,
      translations: [{ ...raw.translations[0], body: 'x'.repeat(100001) }],
    }).success,
  ).toBe(false);
});
it('keeps studio content in lesson snapshots without leaking graded answer keys', () => {
  const plan = lessonTemplate({
    topic: 'Engine lesson',
    audience: 'Learners aged 13+',
    durationMinutes: 15,
    sourceIds: [],
    instructions: '',
  });
  plan.sections[2]!.annotationStudio = annotationStudioDocumentSchema.parse(raw);
  const saved = lessonPlanSchema.parse(plan),
    learner = learnerLessonPlan(saved);
  expect(learner.sections[2]!.annotationStudio?.annotations[0]?.label).toBe('Cylinder');
  expect(
    learner.sections.flatMap((s) => s.activity?.steps ?? []).some((s) => 'correctIds' in s),
  ).toBe(false);
});
it('isolates the supplied studio from cookies, parent DOM and persistent browser storage', () => {
  const html = renderToStaticMarkup(
    createElement(AnnotationStudioFrame, {
      mode: 'play',
      document: annotationStudioDocumentSchema.parse(raw),
      title: 'Engine',
    }),
  );
  expect(html).toContain('sandbox="allow-scripts allow-downloads"');
  expect(html).not.toContain('allow-same-origin');
  expect(html).toContain('Engine — interactive 3D lesson');
});

it('does not mark a lesson dirty for studio timestamps or guide bookkeeping', async () => {
  const { studioContentSignature } = await import('../src/lib/annotation-studio');
  const original = annotationStudioDocumentSchema.parse(raw),
    later = structuredClone(original);
  later.updatedAt = '2026-12-09T10:00:00.000Z';
  later.scene.updated_at = later.updatedAt;
  later.guideDone = ['look'];
  later.thumbnail = 'data:image/jpeg;base64,/9j/';
  expect(studioContentSignature(later)).toBe(studioContentSignature(original));
  later.annotations[0]!.label = 'Changed teaching content';
  expect(studioContentSignature(later)).not.toBe(studioContentSignature(original));
});
