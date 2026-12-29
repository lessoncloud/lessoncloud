import { pictureTeachingFields } from './learning-picture';
import { lessonReferenceSchema } from './lesson-references';
import { bloomLevels, designFields } from './lesson-design';
import { z } from 'zod';
import { annotationStudioDocumentSchema } from './annotation-studio';
import { experienceMediaSchema } from './experience';
import { learningActivitySchema, learningSourceRefSchema } from './learning-activity';
import { presentationDeckSchema } from './presentation-templates';
import { aiGenerationProvenanceSchema } from './ai-generation';
const key = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-zA-Z0-9_-]+$/);
/**
 * Classroom roles from the lesson-creation design. A role says how a section is taught; `kind`
 * still says how the platform renders it, so existing players keep working:
 *   hook → introduction · explore → exploration (with a 3D model) · flipped → practice · check → quiz
 */
/** Where the lesson sits in a syllabus, read from the teacher's request (all optional). */
export const lessonCurriculumSchema = z
  .object({
    board: z.string().trim().min(1).max(40).optional(),
    subject: z.string().trim().min(1).max(80).optional(),
    chapter: z.string().trim().min(1).max(20).optional(),
    chapterTitle: z.string().trim().min(1).max(160).optional(),
    textbook: z.string().trim().min(1).max(160).optional(),
  })
  .strict();
export type LessonCurriculum = z.infer<typeof lessonCurriculumSchema>;

export const lessonSectionRoles = ['hook', 'explore', 'flipped', 'check'] as const;
export type LessonSectionRole = (typeof lessonSectionRoles)[number];
export const lessonRoleKind = {
  hook: 'introduction',
  explore: 'exploration',
  flipped: 'practice',
  check: 'quiz',
} as const;
export const lessonPlanSchema = z
  .object({
    schemaVersion: z.literal(1),
    ...designFields,
    focusProvenance: aiGenerationProvenanceSchema.optional(),
    outlineProvenance: aiGenerationProvenanceSchema.optional(),
    title: z.string().trim().min(3).max(200),
    summary: z.string().trim().min(10).max(2000),
    audience: z.string().trim().min(3).max(200),
    subject: z.string().trim().max(100).default(''),
    durationMinutes: z.number().int().min(5).max(180),
    objectives: z.array(z.string().trim().min(3).max(300)).min(1).max(12),
    sourceIds: z.array(z.string().uuid()).max(20).default([]),
    privateModelId: z.string().uuid().optional(),
    assetId: z.string().uuid().optional(),
    assetVersionId: z.string().uuid().optional(),
    sketchfabUrl: z
      .string()
      .url()
      .max(1000)
      .regex(/^https:\/\/(www\.)?sketchfab\.com\/3d-models\/[a-zA-Z0-9_-]+\/?$/)
      .optional(),
    attribution: z.string().max(1500).default(''),
    /** The textbook pages and 3D models the lesson is made from. */
    references: z.array(lessonReferenceSchema).max(40).optional(),
    /** How the teacher uses it: projected slides, or a document for reading and flipped class. */
    format: z.enum(['presentation', 'document']).optional(),
    /** Editor schema adopted after an explicit migration or new generation. */
    presentationEditorVersion: z.literal(2).optional(),
    /** Version bundle that produced the current generated lesson snapshot. */
    generationProvenance: aiGenerationProvenanceSchema.optional(),
    /** Teaching language, e.g. "en", "hi", "or". */
    language: z
      .string()
      .regex(/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/)
      .optional(),
    /** The AI voice the teacher chose for this lesson; a listener's own choice comes first. */
    voice: z.string().trim().min(1).max(40).optional(),
    /** Board, chapter and textbook, when the teacher named them. */
    curriculum: lessonCurriculumSchema.optional(),
    sections: z
      .array(
        z
          .object({
            id: key,
            kind: z.enum([
              'introduction',
              'explanation',
              'exploration',
              'practice',
              'quiz',
              'recap',
            ]),
            role: z.enum(lessonSectionRoles).optional(),
            bloomLevel: z.enum(bloomLevels).optional(),
            title: z.string().trim().min(3).max(160),
            minutes: z.number().int().min(1).max(180),
            body: z.string().trim().min(10).max(8000),
            notes: z.string().max(4000).default(''),
            sourceRefs: z.array(learningSourceRefSchema).max(10).default([]),
            activity: learningActivitySchema.optional(),
            annotationStudio: annotationStudioDocumentSchema.optional(),
            /** A classroom slide deck from one of the presentation templates. */
            slides: presentationDeckSchema.optional(),
            visual: z
              .discriminatedUnion('kind', [
                z.object({ kind: z.literal('none') }).strict(),
                z
                  .object({
                    kind: z.literal('private'),
                    sourceId: z.string().uuid(),
                    title: z.string().trim().min(1).max(200),
                  })
                  .strict(),
                z
                  .object({
                    kind: z.literal('asset'),
                    assetId: z.string().uuid(),
                    media: experienceMediaSchema,
                  })
                  .strict(),
                z
                  .object({
                    kind: z.literal('sketchfab'),
                    uid: z.string().regex(/^[a-f0-9]{32}$/),
                    title: z.string().trim().min(1).max(200),
                  })
                  .strict(),
                /** A picture the AI drew for a section without a 3D model. */
                z
                  .object({
                    kind: z.literal('picture'),
                    sourceId: z.string().uuid(),
                    /** What the picture shows, also read out by screen readers. */
                    title: z.string().trim().min(1).max(200),
                    ...pictureTeachingFields,
                  })
                  .strict(),
              ])
              .optional(),
          })
          .strict(),
      )
      .min(3)
      .max(24),
  })
  .strict()
  .superRefine((p, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (JSON.stringify(p).length > 8 * 1024 * 1024) issue('Lesson data exceeds 8 MB.');
    if (p.privateModelId && p.assetId) issue('Choose one primary model for the lesson');
    if (new Set(p.sections.map((s) => s.id)).size !== p.sections.length)
      issue('Section IDs must be unique');
    if (p.sections.reduce((n, s) => n + s.minutes, 0) !== p.durationMinutes)
      issue('Section timings must add up to the lesson duration');
    // A classroom lesson may end on its Check (exit ticket) instead of a recap.
    const last = p.sections.at(-1);
    if (
      !p.sections.some((s) => s.kind === 'introduction') ||
      !(last?.kind === 'recap' || (last?.role === 'check' && last.kind === 'quiz'))
    )
      issue('Include an introduction and finish with a recap or a check');
    for (const s of p.sections)
      if (s.role && lessonRoleKind[s.role] !== s.kind)
        issue(`A ${s.role} section must be a ${lessonRoleKind[s.role]} section`);
    if (!p.sections.some((s) => s.kind === 'quiz' && s.activity))
      issue('Include at least one inline quiz');
    for (const s of p.sections) {
      if (['practice', 'quiz'].includes(s.kind) && !s.activity)
        issue('Practice and quiz sections require an activity');
      if (s.kind === 'quiz' && s.activity?.steps.some((q) => q.kind === 'reflection'))
        issue('Use reflections in practice, not scored quiz sections');
    }
    if (Boolean(p.assetId) !== Boolean(p.assetVersionId))
      issue('Pin both the asset and its reviewed version');
  });
export type LessonPlan = z.infer<typeof lessonPlanSchema>;
export const lessonPlanRequestSchema = z
  .object({
    topic: z.string().trim().min(3).max(200),
    audience: z.string().trim().min(3).max(200),
    durationMinutes: z.number().int().min(5).max(180),
    instructions: z.string().max(3000).default(''),
    sourceIds: z.array(z.string().uuid()).max(20).default([]),
    privateModelId: z.string().uuid().optional(),
    assetId: z.string().uuid().optional(),
    sketchfabUrl: lessonPlanSchema.innerType().shape.sketchfabUrl,
  })
  .strict();
export type LessonPlanRequest = z.infer<typeof lessonPlanRequestSchema>;
export const lessonReviewSchema = z
  .object({
    facts: z.literal(true),
    answers: z.literal(true),
    mappings: z.literal(true),
    rights: z.literal(true),
  })
  .strict();
export const initialLessonActivityState = () => ({
  stepIndex: 0,
  earned: 0,
  mistakes: 0,
  stepMistakes: 0,
  status: 'active' as const,
  feedback: '',
  scene: { exploded: false, isolatedTargetId: null },
});
/** A learner never receives instructor notes, grading keys or hidden component mappings. */
export function learnerLessonPlan(plan: LessonPlan) {
  return {
    ...plan,
    sections: plan.sections.map(({ notes: _notes, activity, ...s }) => ({
      ...s,
      ...(activity
        ? {
            activity: {
              ...activity,
              steps: activity.steps.map((step) => {
                const safe: Record<string, unknown> = { ...step };
                for (const k of ['correctIds', 'correctOrder', 'pairs', 'targetId', 'explanation'])
                  delete safe[k];
                if (step.kind === 'order')
                  safe.items = [...step.items].sort((a, b) => a.id.localeCompare(b.id));
                return safe;
              }),
            },
          }
        : {}),
    })),
  };
}
