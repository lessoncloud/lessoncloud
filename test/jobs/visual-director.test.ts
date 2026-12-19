import { describe, expect, it } from 'vitest';
import {
  applyVisualPlanToLesson,
  buildDeterministicVisualPlan,
  type AvailableLessonModel,
} from '../../src/server/jobs/learning/visual-director';
import { lessonTemplate } from '../../src/lib/types/dto/lesson-template';

const outerHeart: AvailableLessonModel = {
  reference: 'private:11111111-1111-4111-8111-111111111111',
  title: 'Human Heart Exterior',
  role: 'Exterior view',
  visual: {
    kind: 'private',
    sourceId: '11111111-1111-4111-8111-111111111111',
    title: 'Human Heart Exterior',
  },
};

const innerHeart: AvailableLessonModel = {
  reference: 'private:22222222-2222-4222-8222-222222222222',
  title: 'Human Heart Chambers Cutaway',
  role: 'Internal anatomy',
  visual: {
    kind: 'private',
    sourceId: '22222222-2222-4222-8222-222222222222',
    title: 'Human Heart Chambers Cutaway',
  },
};

describe('Visual Director background planner', () => {
  it('assigns multiple 3D models to distinct slides and leaves quiz slides untouched', () => {
    const plan = lessonTemplate({
      topic: 'Human heart anatomy',
      audience: 'High school',
      durationMinutes: 30,
      instructions: '',
      sourceIds: [],
    });

    const visualPlan = buildDeterministicVisualPlan(plan, [outerHeart, innerHeart], {
      maxImages: 2,
    });

    const modelAssignments = visualPlan.assignments.filter((a) => a.visualKind === 'model');
    expect(modelAssignments).toHaveLength(2);
    expect(modelAssignments[0]!.modelReference).toBe(outerHeart.reference);
    expect(modelAssignments[1]!.modelReference).toBe(innerHeart.reference);
    expect(modelAssignments[0]!.sectionId).not.toBe(modelAssignments[1]!.sectionId);

    const updated = applyVisualPlanToLesson(plan, visualPlan, [outerHeart, innerHeart]);
    const sectionA = updated.sections.find((s) => s.id === modelAssignments[0]!.sectionId);
    const sectionB = updated.sections.find((s) => s.id === modelAssignments[1]!.sectionId);
    expect(sectionA?.visual).toEqual(outerHeart.visual);
    expect(sectionB?.visual).toEqual(innerHeart.visual);

    const quiz = updated.sections.find((s) => s.kind === 'quiz');
    expect(quiz?.visual).toBeUndefined();
  });

  it('plans clean slide illustrations when no 3D models are attached', () => {
    const plan = lessonTemplate({
      topic: 'Human heart circulation',
      audience: 'Learners aged 13+',
      durationMinutes: 30,
      instructions: '',
      sourceIds: [],
    });

    const visualPlan = buildDeterministicVisualPlan(plan, [], { maxImages: 2 });
    const imageAssignments = visualPlan.assignments.filter((a) => a.visualKind === 'image');
    expect(imageAssignments.length).toBeGreaterThan(0);
    expect(imageAssignments.length).toBeLessThanOrEqual(2);
    expect(imageAssignments[0]!.imagePrompt).toContain('No text, letters, labels');
  });
});
