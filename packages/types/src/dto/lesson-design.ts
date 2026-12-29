import { z } from 'zod';
import { CATEGORIES, CATEGORY_MAP } from './lesson-categories';
import { presentationTemplateIds } from './presentation-templates';

export { CATEGORIES as LESSON_CATEGORIES, CATEGORY_MAP as LESSON_CATEGORY_MAP };
export const bloomLevels = ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'] as const;
export type BloomLevel = (typeof bloomLevels)[number];
export const bloomEvidence: Record<BloomLevel, string> = {
  Remember: 'Recall a key fact or label without a prompt.',
  Understand: 'Explain the idea in your own words and give an example.',
  Apply: 'Use the idea in a new situation and show your steps.',
  Analyze: 'Compare the parts and explain a relationship between them.',
  Evaluate: 'Defend a judgment with a criterion and supporting evidence.',
  Create: 'Make an original model, plan or solution and explain a design choice.',
};
export function inferBloom(text: string): BloomLevel {
  if (/\b(create|design|develop|compose|invent|construct|produce|build)\b/i.test(text)) return 'Create';
  if (/\b(evaluate|assess|defend|judge|justify|critique)\b/i.test(text)) return 'Evaluate';
  if (/\b(analy[sz]e|contrast|compare|differentiate|distinguish|investigate)\b/i.test(text)) return 'Analyze';
  if (/\b(apply|use|solve|calculate|demonstrate|predict|implement|compute)\b/i.test(text)) return 'Apply';
  if (/\b(recall|name|list|identify|define|label|recognize)\b/i.test(text)) return 'Remember';
  return 'Understand';
}

export const classificationSchema = z.object({
  categoryId: z.string().max(60),
  subcategoryId: z.string().max(60),
}).strict().refine(({ categoryId, subcategoryId }) =>
  CATEGORY_MAP.get(categoryId)?.subcategories.some(item => item.id === subcategoryId),
  'Choose a subcategory within the selected category.');
export type LessonClassification = z.infer<typeof classificationSchema>;
export const designFields = {
  topic: z.string().trim().min(1).max(160).optional(),
  classification: classificationSchema.optional(),
  templateId: z.enum(presentationTemplateIds).optional(),
  bloomLevels: z.array(z.enum(bloomLevels)).min(1).max(12).optional(),
};

export function classifyTopic(text: string): LessonClassification | undefined {
  const normalized = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const aliases: [RegExp, string][] = [
    [/\b(heart|cardiac|circulatory)\b/, 'cardiology'],
    [/\b(eye|retina|cornea)\b/, 'ophthalmology'],
    [/\b(anatomy|lungs?|digestive|skeleton|organs?)\b/, 'anatomy-physiology'],
    [/\bcells?\b/, 'cell-biology'], [/\b(plants?|photosynthesis)\b/, 'botany'],
    [/\b(gear|gears|engine|torque|lever)\b/, 'mechanical'],
    [/\b(cone|triangle|volume|circle|area)\b/, 'geometry'],
    [/\b(volcano|volcanoes)\b/, 'volcanology'], [/\b(planets?|orbits?)\b/, 'solar-system'],
    [/\b(motion|gravity|force|forces)\b/, 'classical-mechanics'],
    [/\b(circuit|circuits|electricity|magnetism)\b/, 'electromagnetism'],
    [/\b(light|lenses|refraction)\b/, 'optics'], [/\b(climate|warming)\b/, 'climate-science'],
    [/\b(harappa|mohenjo|artefacts?)\b/, 'archaeology'],
    [/\b(dams?|irrigation)\b/, 'water-resources'],
  ];
  const alias = aliases.find(([pattern]) => pattern.test(normalized))?.[1];
  const matches = CATEGORIES.flatMap(category => category.subcategories.map(sub => ({
    categoryId: category.id, subcategoryId: sub.id,
    score: sub.id === alias ? 100 : [sub.id, sub.label].reduce((n, label) => {
      const term = label.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
      return (' ' + normalized + ' ').includes(' ' + term + ' ') ? Math.max(term.length, n) : n;
    }, 0),
  }))).sort((a,b) => b.score - a.score);
  const best = matches[0];
  return best?.score ? { categoryId: best.categoryId, subcategoryId: best.subcategoryId } : undefined;
}

/** Scaffold towards the selected outcomes while leaving a teacher's overrides intact. */
export function sectionBloom(role: string, levels: BloomLevel[], position: number): BloomLevel {
  const ordered = bloomLevels.filter(level => levels.includes(level));
  const target = ordered.at(-1) ?? 'Understand';
  if (role === 'check' || role === 'flipped') return target;
  if (role === 'hook') return target === 'Remember' ? target : 'Understand';
  return ordered[Math.min(position, ordered.length - 1)] ?? target;
}
