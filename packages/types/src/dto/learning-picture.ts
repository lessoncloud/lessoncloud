import { z } from 'zod';

/**
 * How a learning picture explains its idea: one object with named parts, the stages of a process,
 * or cases side by side. The words are never drawn: image models misspell them. They are kept as
 * text beside the picture, so they are exact, translated, readable aloud and editable.
 */
export const pictureForms = ['parts', 'steps', 'compare'] as const;
export type PictureForm = (typeof pictureForms)[number];

export const pictureLabelSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    note: z.string().trim().max(200).default(''),
    /** Where it points on the picture, from 0 (left, top) to 1. For panels, the panel's middle. */
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
  })
  .strict();
export type PictureLabel = z.infer<typeof pictureLabelSchema>;
export const MAX_PICTURE_LABELS = 8;

/** Added to a section's `picture` visual. Older pictures have none of these. */
export const pictureTeachingFields = {
  form: z.enum(pictureForms).optional(),
  labels: z.array(pictureLabelSchema).max(MAX_PICTURE_LABELS).optional(),
  /** The idea to take away from the picture. */
  caption: z.string().trim().max(300).optional(),
};

const text = (max: number) => z.string().trim().transform((s) => s.slice(0, max).trim());
export const picturePlanSchema = z.object({
  n: z.coerce.number().int(),
  kind: z.enum(pictureForms).catch('parts'),
  scene: text(1600),
  labels: z
    .array(z.object({ name: text(60), note: text(200).catch(''), look: text(200).catch('') }))
    .catch([])
    .transform((all) => all.filter((l) => l.name).slice(0, 6)),
  caption: text(300).catch(''),
  alt: text(200).catch(''),
});
export type PicturePlan = z.infer<typeof picturePlanSchema>;

/** A plan worth drawing: it says what to draw, and it has something to teach. */
export const usablePlan = (plan: PicturePlan) =>
  plan.scene.length > 30 && plan.labels.length >= 2 && (plan.kind === 'parts' || plan.labels.length <= 4);

export const pictureCheckSchema = z.object({ correct: z.boolean(), problem: text(300).catch('') });

export interface PartPoint { readonly n: number; readonly x: number; readonly y: number }
const number = z.coerce.number();
const pointAt = z.union([
  z.object({ n: number, point_2d: z.tuple([number, number]) }).transform((p) => ({ n: p.n, x: p.point_2d[0], y: p.point_2d[1] })),
  z.object({ n: number, x: number, y: number }),
]);
/** Where the vision model says each part is (0–1000 on each side), as points from 0 to 1. */
export const partPointsSchema = (names: readonly string[], asked: readonly number[]) => z.object({ points: z.array(z.unknown()) }).transform(({ points }) =>
  points.flatMap((raw, i): PartPoint[] => {
    // Bare points can only be matched when there is one for each part, in order.
    const value = !Array.isArray(raw) ? raw : points.length === asked.length ? { n: asked[i], point_2d: raw } : null;
    // Some answers name the part instead of giving its number.
    const given = (value as { n?: unknown } | null)?.n;
    const named = typeof given === 'string' ? names.findIndex((name) => name.toLowerCase() === given.trim().toLowerCase()) : -1;
    const p = pointAt.safeParse(named >= 0 ? { ...(value as object), n: named + 1 } : value);
    if (!p.success || !Number.isInteger(p.data.n)) return [];
    const { n, x, y } = p.data;
    return x < 0 || y < 0 || x > 1000 || y > 1000 ? [] : [{ n, x: Math.round(x) / 1000, y: Math.round(y) / 1000 }];
  }),
);

/** Points for parts of the plan, one each, and never two on one spot. */
export function distinctPoints(plan: PicturePlan, points: readonly PartPoint[], taken: readonly PartPoint[] = []): PartPoint[] {
  const kept: PartPoint[] = [];
  for (const p of points)
    if (p.n >= 1 && p.n <= plan.labels.length &&
      ![...taken, ...kept].some((q) => q.n === p.n || Math.hypot(q.x - p.x, q.y - p.y) < 0.025)) kept.push(p);
  return kept;
}

const MARKS = 'ABCDEFGH';
/** Points get letters in another order than the parts, so an answer can't be guessed from the list. */
export const letteredPoints = (points: readonly PartPoint[]) =>
  [...points].reverse().slice(0, MARKS.length).map((point, i) => ({ letter: MARKS[i]!, point }));

export const pictureMarksSchema = z.object({
  marks: z.array(z.object({ letter: z.string().trim().toUpperCase(), on: number }).catch({ letter: '', on: 0 })),
});
/** The points that were seen to be on their own part. A wrong pointer teaches the wrong thing. */
export function confirmedPoints(points: readonly PartPoint[], answer: z.infer<typeof pictureMarksSchema>): PartPoint[] {
  return letteredPoints(points)
    .filter(({ letter, point }) => answer.marks.find((m) => m.letter === letter)?.on === point.n)
    .map(({ point }) => point);
}

export function placedLabels(plan: PicturePlan, points: readonly PartPoint[]): PictureLabel[] {
  if (plan.kind !== 'parts')
    return plan.labels.map(({ name, note }, i) => ({ name, note, x: (i + 0.5) / plan.labels.length, y: 0.5 }));
  return plan.labels.flatMap(({ name, note }, i) => {
    const point = points.find((p) => p.n === i + 1);
    return point ? [{ name, note, x: point.x, y: point.y }] : [];
  });
}
