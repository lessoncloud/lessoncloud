import { z } from 'zod';
import type { ChatMessage } from '../../lib/ai';
import { prompt as promptOf, type PromptText } from '@lessoncloud/db/ai-prompt-store';

/** Leo's look at a 3D model before writing labels. See docs/AI-SERVICES-VERSIONING.md (`studio.labels`). */
export const STUDIO_LABELS_VERSION = '1.1.0';
export const LABEL_FOCUSES = ['parts', 'process', 'real_life'] as const;
export type LabelFocus = (typeof LABEL_FOCUSES)[number];

export const suggestRequest = z
  .object({
    title: z.string().trim().min(1).max(300),
    language: z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/).default('en'),
    parts: z.array(z.string().trim().min(1).max(200)).max(150).default([]),
    /** The most labels this model can carry. */
    most: z.number().int().min(1).max(12).default(12),
    /** The levels this teacher teaches, from their profile. */
    teaches: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
    /** A small picture of the model, drawn in the browser. */
    picture: z
      .string()
      .max(400_000)
      .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/)
      .optional(),
  })
  .strict();

const answer = z.object({
  summary: z.string().trim().min(1).max(600),
  ideas: z
    .array(
      z.object({
        focus: z.string().optional().nullable(),
        topic: z.string().trim().min(1).max(300),
        audiences: z.union([z.string(), z.array(z.string())]).optional().nullable(),
        count: z.coerce.number().optional().nullable(),
      }),
    )
    .min(1),
});
export type LabelSuggestion = {
  summary: string;
  ideas: { focus: LabelFocus; topic: string; audiences: string[]; count: number }[];
};

export async function suggestMessages(
  input: z.infer<typeof suggestRequest>,
  parts: string[],
  language: string,
): Promise<{ messages: ChatMessage[]; prompts: PromptText[] }> {
  const system = await promptOf('labels.ideas', { most: input.most, language });
  const text = [
    `Model name: ${input.title}`,
    parts.length ? `Part names: ${parts.slice(0, 80).join(', ')}` : 'The model has no useful part names.',
    input.teaches.length
      ? `This teacher teaches: ${input.teaches.join(', ')}. Choose these levels when they suit the topic.`
      : null,
  ]
    .filter(Boolean)
    .join('\n');
  const messages: ChatMessage[] = [
    { role: 'system', content: system.text },
    {
      role: 'user',
      content: input.picture
        ? [
            { type: 'text', text },
            { type: 'image_url', image_url: { url: input.picture } },
          ]
        : text,
    },
  ];
  return { messages, prompts: [system] };
}

/** Reads the answer leniently: anything usable is kept, and the rest gets a sensible value. */
export function readSuggestion(value: unknown, most: number): LabelSuggestion | null {
  const parsed = answer.safeParse(value);
  if (!parsed.success) return null;
  const least = Math.min(2, most);
  return {
    summary: parsed.data.summary,
    ideas: parsed.data.ideas.slice(0, 3).map((idea, index) => {
      const audiences = (Array.isArray(idea.audiences) ? idea.audiences : (idea.audiences ?? '').split(','))
        .map((a) => a.trim().slice(0, 60))
        .filter(Boolean);
      const count = Math.round(idea.count ?? 0) || Math.min(6, most);
      return {
        focus: LABEL_FOCUSES.find((f) => f === idea.focus) ?? LABEL_FOCUSES[index]!,
        topic: idea.topic.replace(/^["“]|["”.]$/g, ''),
        audiences: [...new Set(audiences)].slice(0, 3),
        count: Math.min(most, Math.max(least, count)),
      };
    }),
  };
}
