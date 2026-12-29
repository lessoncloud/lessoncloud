import { VOICE_CREDITS_PER_1K } from './voice-text';
/**
 * What AI work costs in credits. One table for the server (which charges) and the UI (which shows
 * the prices). Change a rate here and both follow.
 *
 * Text: tokens in and out of the model, out costing four times in. Tokens come from the AI service
 * when the worker reports them; otherwise they are estimated at four characters a token.
 * Leo's background work (lesson builds, revisions, illustrations) has a fixed price, charged when it
 * is queued and given back if it fails or never runs.
 */
export const CREDIT_RATES = {
  /** Credits per 1,000 tokens sent to the model. */
  inputPer1k: 10,
  /** Credits per 1,000 tokens the model writes. */
  outputPer1k: 40,
  /** Tokens counted for each picture sent with a question. */
  imageInputTokens: 800,
  /** The smallest charge for one AI answer. */
  minimum: 1,
} as const;

/** Fixed prices for Leo's background tasks, by task kind. Unlisted kinds use no AI and cost nothing. */
export const TASK_CREDITS: Record<string, number> = {
  plan_generate: 1_500,
  plan_revise: 600,
  image_generate: 400,
};

/** An AI cover picture for a lesson or simulation, charged once it is saved. */
export const THUMBNAIL_CREDITS = 100;

/**
 * Credits a task needs available before it starts. Agent turns run in the app and are charged per
 * AI answer, so this is only the check, sized for building a full lesson.
 */
export const TASK_ESTIMATE: Record<string, number> = {
  ...TASK_CREDITS,
  agent_turn: 1_500,
};

export const estimateTokens = (characters: number) => Math.ceil(characters / 4);

export function chatCredits(inputTokens: number, outputTokens: number) {
  const credits =
    (Math.max(0, inputTokens) * CREDIT_RATES.inputPer1k +
      Math.max(0, outputTokens) * CREDIT_RATES.outputPer1k) /
    1000;
  return Math.max(CREDIT_RATES.minimum, Math.ceil(credits));
}

export const SCENE_RANGE = [100, 450] as const;

/** For planning, budget the high end of a typical scene request. */
export function creationEstimate(tokens: number, lessonPercent?: number) {
  const share = Math.min(100, Math.max(0, lessonPercent ?? 100));
  // Without a split, compare the two alternatives using the full budget for each.
  const scenePercent = lessonPercent === undefined ? 100 : 100 - share;
  return {
    lessons: Math.floor(tokens * share / 100 / TASK_CREDITS.plan_generate!),
    scenes: Math.floor(tokens * scenePercent / 100 / SCENE_RANGE[1]),
  };
}

/** What each kind of AI work typically costs, for the price list people see. */
export const CREDIT_PRICE_LIST: readonly {
  work: string;
  /** One price, or a typical range. */
  credits: number | readonly [number, number];
  about?: boolean;
  note?: string;
}[] = [
  { work: 'Build a lesson with Leo', credits: TASK_ESTIMATE.agent_turn!, about: true, note: 'Charged per AI answer while the lesson is written' },
  { work: 'Generate a lesson (background)', credits: TASK_CREDITS.plan_generate! },
  { work: 'Revise a lesson or one section', credits: TASK_CREDITS.plan_revise! },
  { work: 'Create an illustration', credits: TASK_CREDITS.image_generate!, note: 'Leo adds up to two to a lesson, or four when it has no 3D model, where a section has no 3D model' },
  { work: 'Cover picture for a lesson or simulation', credits: THUMBNAIL_CREDITS, note: 'Made once, when it is first saved' },
  { work: 'Suggest 3D markers for a model', credits: [60, 120], about: true },
  { work: 'Read aloud with the AI voice', credits: VOICE_CREDITS_PER_1K, note: 'For 1,000 characters, about a minute of speech. Free when the same words were read before' },
  { work: 'Lesson outline draft', credits: [60, 90], about: true },
  { work: 'Build or change a simulation with AI', credits: SCENE_RANGE, about: true, note: 'Charged per AI answer; a fix-up pass may be added' },
  { work: 'Lesson focus, model plan or prompt check', credits: [5, 50], about: true },
];

export function priceLabel(row: (typeof CREDIT_PRICE_LIST)[number], format: (n: number) => string) {
  const value = typeof row.credits === 'number'
    ? format(row.credits)
    : `${format(row.credits[0])}–${format(row.credits[1])}`;
  return row.about ? `about ${value}` : value;
}
