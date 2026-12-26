import { z } from 'zod';

/**
 * Version bundle for content authored by the lesson writer in this repository.
 * Bump promptSetVersion when any prompt in the pipeline changes; bump serviceVersion when the
 * orchestration or post-processing behavior changes. Keep outputSchemaVersion aligned with the
 * validated LessonPlan schema.
 */
export const LESSON_CONTENT_GENERATION_VERSION = {
  serviceId: 'lesson.content',
  serviceVersion: '1.4.0',
  promptSetVersion: '1.3.0',
  outputSchemaVersion: 3,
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

export const LESSON_FOCUS_VERSION = {
  serviceId: 'lesson.focus', serviceVersion: '1.1.0', promptSetVersion: '1.1.0', outputSchemaVersion: 2,
} as const;
export const LESSON_OUTLINE_VERSION = {
  serviceId: 'lesson.outline', serviceVersion: '1.1.0', promptSetVersion: '1.1.0', outputSchemaVersion: 2,
} as const;
