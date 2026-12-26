import type { LessonPlan } from './dto/lesson-plan';
/**
 * The section whose model or scene a section shows when presented.
 *
 * A section shows only its own visual, so Present matches the draft editor: a slide without a model
 * presents without one. Older lessons attached a single model to the whole lesson and no section
 * has a visual of its own; only there does a section borrow the lesson's model, so those lessons
 * do not lose their 3D stage.
 */
export function lessonVisualSection(plan: LessonPlan, section: LessonPlan['sections'][number]) {
  if (section.visual) return section.visual.kind === 'none' ? undefined : section;
  if (section.activity && section.activity.scene.kind !== 'none') return section;
  if (plan.sections.some((s) => s.visual)) return undefined;
  return (
    plan.sections.find((s) => s.activity?.scene.kind === 'model') ??
    plan.sections.find((s) => s.kind !== 'quiz' && s.activity && s.activity.scene.kind !== 'none')
  );
}
