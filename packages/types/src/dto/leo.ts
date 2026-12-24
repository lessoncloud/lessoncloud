/**
 * The contract between Leo (the AI worker, apps/leo) and the web app.
 *
 * Leo has no database access: it posts one of these through jobs.php, and the web app checks and
 * saves it (server/api/modules/learning-hub/settle.ts). `leo: 1` marks a result not saved yet.
 */
import { z } from 'zod';
import { lessonPlanSchema } from './lesson-plan';

const uuid = z.string().uuid();
const folderRef = z.union([uuid, z.literal('previous')]);

export const leoImageSchema = z
  .object({
    /** The lesson section it illustrates; absent for an image that stands alone. */
    sectionId: z.string().max(80).optional(),
    title: z.string().trim().min(1).max(200),
    mime: z.literal('image/webp'),
    data: z.string().max(1_500_000),
    model: z.string().max(120).default('image'),
  })
  .strict();

/** Work on the person's own library, which only the web app can carry out. */
export const leoOperationSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('create_folder'),
      title: z.string().trim().min(1).max(120),
      parentId: folderRef.nullable().optional(),
      scope: z.enum(['lesson', 'source', 'model']).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('organize_folder'),
      folderId: folderRef.optional(),
      title: z.string().trim().min(1).max(120).optional(),
      scope: z.enum(['lesson', 'source', 'model']).optional(),
      operation: z.enum(['add', 'move']).default('add'),
    })
    .strict(),
  z
    .object({
      action: z.literal('rename_folder'),
      folderId: folderRef,
      title: z.string().trim().min(1).max(120),
    })
    .strict(),
  z
    .object({
      action: z.literal('move_folder'),
      folderId: folderRef,
      parentId: folderRef.nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal('find_lessons'),
      query: z.string().max(100).default(''),
    })
    .strict(),
  z
    .object({
      action: z.literal('find_models'),
      query: z.string().max(100).default(''),
    })
    .strict(),
]);
export type LeoOperation = z.infer<typeof leoOperationSchema>;

export const leoResultSchema = z
  .object({
    leo: z.literal(1),
    /** Fields shown to the person as they are: message, action, questions, sources. */
    reply: z.record(z.unknown()).default({}),
    definition: lessonPlanSchema.optional(),
    /** Set when `definition` is a proposed revision of an existing draft. */
    planId: uuid.optional(),
    baseRevision: z.number().int().min(0).optional(),
    images: z.array(leoImageSchema).max(4).default([]),
    operations: z.array(leoOperationSchema).max(6).default([]),
  })
  .strict();
export type LeoResult = z.input<typeof leoResultSchema>;
