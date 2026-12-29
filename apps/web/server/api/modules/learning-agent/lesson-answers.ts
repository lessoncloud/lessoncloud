/**
 * What the lesson writer accepts from the AI. A usable part is kept even when another part is wrong:
 * asking for a whole answer again can take over a minute.
 */
import { z } from 'zod';

/** 1 or "1". Never a guess: a missing number must not become 0. */
const index = z.union([z.number(), z.string().trim().regex(/^\d{1,2}$/).transform(Number)]);

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * Reads an answer against its schema, also when the AI put it inside something larger
 * (`{"lesson_plan": {...}}`): each object in it is tried, outermost first.
 */
export function readAnswer<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, answer: unknown): T | null {
  let level = [answer];
  for (let depth = 0; depth < 4 && level.length; depth++) {
    for (const value of level) {
      const parsed = schema.safeParse(value);
      if (parsed.success) return parsed.data;
    }
    level = level.flatMap((value) => (isObject(value) ? Object.values(value).filter(isObject) : []));
  }
  return null;
}

/** Quiz questions under another name ("assessment_questions") are still the questions. */
const namedQuestions = (value: unknown) => {
  if (!isObject(value) || Array.isArray(value.questions)) return value;
  const questions = Object.values(value).find(
    (list): list is Json[] => Array.isArray(list) && list.length > 0 && list.every((q) => isObject(q) && 'question' in q && 'choices' in q),
  );
  return questions
    ? { questions: questions.map((q) => ({ ...q, objectiveIndex: q.objectiveIndex ?? q.objective_index })) }
    : value;
};

const quizQuestion = z.object({
  objectiveIndex: index.pipe(z.number().int().min(0).max(11)).optional().catch(undefined),
  question: z.string().trim().min(5).max(1500),
  choices: z.array(z.union([z.string(), z.number().transform(String)]).pipe(z.string().trim().min(1).max(300))).min(2).max(6),
  answer: index.pipe(z.number().int().min(0).max(5)),
  explanation: z.string().trim().min(3).max(2000),
});
/** Each question stands alone: a faulty one is dropped, not the whole answer with it. */
export const quizAnswer = z.preprocess(namedQuestions, z.object({
  questions: z
    .array(z.unknown())
    .transform((items) => items.flatMap((q) => quizQuestion.safeParse(q).data ?? []).slice(0, 8))
    .refine((questions) => questions.length > 0),
}));
/** Text for a slide. Too long is cut at a word, since asking for the whole deck again takes a minute. */
const slideText = (max: number, min = 0) =>
  z.string().trim().min(min).transform((text) =>
    text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…`,
  );

export const freeformAnswer = z.object({
  slides: z.array(z.object({
    step: slideText(24, 1),
    question: slideText(120, 1),
    text: slideText(220).default(''),
    say: slideText(400).default(''),
    scene: z.enum(['stage', 'split']).catch('stage'),
  })).min(2).max(6),
});

export const deckAnswer = z.object({
  slides: z.array(
    z.object({
      question: slideText(120, 3),
      // Too long for its place, it is dropped rather than cut in the middle of a phrase.
      label: z.string().trim().min(2).max(24).optional().catch(undefined),
      // The slide keeps its own wording for any part that comes back unusable.
      text: slideText(220).optional().catch(undefined),
      say: slideText(400).optional().catch(undefined),
      items: z.array(slideText(200, 1)).min(1).max(6).optional().catch(undefined),
      reveal: slideText(600, 3).optional().catch(undefined),
      board: z.tuple([slideText(40, 1), slideText(40, 1)]).optional().catch(undefined),
    }),
  ),
});
