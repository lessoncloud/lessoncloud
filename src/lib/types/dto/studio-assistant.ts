/** Shared by the annotation studio assistant panel and its API route. */
import { z } from 'zod';

const language = z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/);
const shortText = z.string().max(4000);

export const studioAssistantRequestSchema = z
  .object({
    message: z.string().trim().min(1).max(2000),
    history: z
      .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) }))
      .max(12)
      .default([]),
    studio: z.object({
      title: z.string().max(500),
      description: z.string().max(4000).nullable(),
      language,
      languages: z.array(language).min(1).max(64),
      selectedId: z.string().uuid().nullable().optional(),
      annotations: z
        .array(
          z.object({
            id: z.string().uuid(),
            order: z.number().int().min(0),
            title: z.string().max(500),
            body: shortText,
            part: z.string().max(1000).nullable(),
          }),
        )
        .max(100),
      parts: z
        .array(
          z.object({
            path: z.string().max(1000),
            name: z.string().max(300),
            /** Share of the model's bounding volume, 0–1 — lets the model tell a hull from a bolt. */
            size: z.number().min(0).max(1),
            /** Coarse location inside the model's bounds, e.g. "top front left". */
            where: z.string().max(60),
          }),
        )
        .max(400),
      animations: z
        .array(z.object({ index: z.number().int().min(0), name: z.string().max(300) }))
        .max(100),
      quizQuestions: z.number().int().min(0).max(100),
    }),
  })
  .strict();
export type StudioAssistantRequest = z.infer<typeof studioAssistantRequestSchema>;

const title = z.string().trim().min(1).max(120);
const body = z.string().trim().min(1).max(1200);
/** "Ask the class": one question that gets students talking at this hotspot. */
const ask = z.string().trim().min(1).max(300);

export const studioAssistantActionSchema = z.discriminatedUnion('type', [
  z
    .object({ type: z.literal('add_label'), part: z.string(), title, body, ask: ask.optional() })
    .strict(),
  z
    .object({
      type: z.literal('edit_label'),
      id: z.string(),
      title: title.optional(),
      body: body.optional(),
      ask: ask.optional(),
    })
    .strict(),
  z.object({ type: z.literal('remove_label'), id: z.string() }).strict(),
  z
    .object({ type: z.literal('reorder_labels'), ids: z.array(z.string()).min(2).max(100) })
    .strict(),
  z
    .object({
      type: z.literal('set_details'),
      title: title.optional(),
      description: z.string().trim().max(1200).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('translate'),
      language,
      items: z
        .array(z.object({ id: z.string(), title, body, ask: ask.optional() }).strict())
        .min(1)
        .max(100),
    })
    .strict(),
  z.object({ type: z.literal('build_quiz'), ids: z.array(z.string()).min(1).max(100) }).strict(),
]);
export type StudioAssistantAction = z.infer<typeof studioAssistantActionSchema>;

export interface StudioAssistantResult {
  readonly reply: string;
  readonly actions: readonly StudioAssistantAction[];
  readonly mode: 'ai' | 'unavailable';
  readonly model?: string;
}
