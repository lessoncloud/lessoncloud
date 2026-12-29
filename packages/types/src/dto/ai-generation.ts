import { z } from 'zod';

/**
 * Version bundle for content authored by the lesson writer in this repository.
 * Bump promptSetVersion when any prompt in the pipeline changes; bump serviceVersion when the
 * orchestration or post-processing behavior changes. Keep outputSchemaVersion aligned with the
 * validated LessonPlan schema.
 */
export const LESSON_CONTENT_GENERATION_VERSION = {
  serviceId: 'lesson.content',
  serviceVersion: '1.12.0',
  promptSetVersion: '1.11.0',
  outputSchemaVersion: 5,
} as const;

const version = z.string().regex(/^\d+\.\d+\.\d+$/);

/** Provenance attached to a generated content snapshot, not to manually edited content. */
export const aiGenerationProvenanceSchema = z
  .object({
    serviceId: z.string().trim().min(1).max(100),
    serviceVersion: version,
    promptSetVersion: version,
    outputSchemaVersion: z.number().int().positive(),
    /** Provider/model revision, when the worker reports it. Never store credentials here. */
    modelId: z.string().trim().min(1).max(200).optional(),
    generatedAt: z.string().datetime().optional(),
  })
  .strict();

export type AiGenerationProvenance = z.infer<typeof aiGenerationProvenanceSchema>;

/** A picture that explains a section: planned, drawn, checked and labelled. */
export const LEARNING_PICTURE_VERSION = {
  serviceId: 'lesson.picture', serviceVersion: '1.0.0', promptSetVersion: '1.0.0', outputSchemaVersion: 1,
} as const;
export const LESSON_FOCUS_VERSION = {
  serviceId: 'lesson.focus', serviceVersion: '1.1.0', promptSetVersion: '1.1.0', outputSchemaVersion: 2,
} as const;
/** Answers and message reading in the lesson conversation. Nothing it writes is saved in a lesson. */
export const LESSON_CHAT_VERSION = {
  serviceId: 'lesson.chat', serviceVersion: '1.0.0', promptSetVersion: '1.0.0', outputSchemaVersion: 1,
} as const;
/** What a message typed on Home asks for, with a short reply when it is only conversation. */
export const HOME_INTENT_VERSION = {
  serviceId: 'home.intent', serviceVersion: '1.3.0', promptSetVersion: '1.3.0', outputSchemaVersion: 3,
} as const;
export const LESSON_OUTLINE_VERSION = {
  serviceId: 'lesson.outline', serviceVersion: '1.4.0', promptSetVersion: '1.4.0', outputSchemaVersion: 2,
} as const;
