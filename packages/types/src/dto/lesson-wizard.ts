import { aiGenerationProvenanceSchema } from './ai-generation';
import { bloomLevels, designFields } from './lesson-design';
import { flows, flowSchema, flowSummary } from './presentation-flow';
/**
 * Lesson creation as a conversation with LessonCloud ("From one prompt to a lesson ready to teach").
 *
 * The teacher describes the lesson once. LessonCloud keeps a brief (topic, class, length, language,
 * format) and asks only for what the teacher hasn't said, then proposes 3D models and a timed
 * outline the teacher can change by tapping or by just saying so. Nothing is generated until the
 * outline is confirmed, and the lesson must follow it exactly — same sections, order, roles,
 * minutes and models. The AI reads what the teacher means; trusted code here decides what happens
 * next, so the flow can't skip a rule or invent a class the teacher never named.
 */
import { z } from 'zod';

import {
  lessonCurriculumSchema,
  lessonSectionRoles,
  type LessonCurriculum,
  type LessonSectionRole,
} from './lesson-plan';

/** The languages lessons, labels and narration are offered in: 3DPlayground's platform set. */
export const LESSON_LANGUAGES = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'mr', label: 'Marathi', native: 'मराठी' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'gu', label: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা' },
  { code: 'ml', label: 'Malayalam', native: 'മലയാളം' },
  { code: 'pa', label: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  { code: 'or', label: 'Odia', native: 'ଓଡ଼ିଆ' },
  { code: 'id', label: 'Indonesian', native: 'Bahasa Indonesia' },
  { code: 'ms', label: 'Malay', native: 'Bahasa Melayu' },
] as const;
export type LessonLanguage = (typeof LESSON_LANGUAGES)[number]['code'];
export const LESSON_LANGUAGE_CODES = LESSON_LANGUAGES.map((lang) => lang.code) as [
  LessonLanguage,
  ...LessonLanguage[],
];
export const lessonLanguageSchema = z.enum(LESSON_LANGUAGE_CODES);
/** English name of a lesson language, e.g. "hi" → "Hindi"; English for anything unknown. */
export function lessonLanguageName(code: string | null | undefined) {
  return LESSON_LANGUAGES.find((lang) => lang.code === code)?.label ?? 'English';
}

export const CLASS_CHOICES = [
  'Class 6–8',
  'Class 8',
  'Class 9–10',
  'Class 11–12',
  '1st year UG',
  '2nd year engineering',
  'Final year UG',
  'Postgraduate',
] as const;
export const LENGTH_CHOICES = [30, 40, 45, 60] as const;

export const ROLE_LABELS: Record<LessonSectionRole, string> = {
  hook: 'Hook',
  explore: '3D explore',
  flipped: 'Flipped',
  check: 'Check',
};
/** A section's label: an explore section is only called 3D when it has a model. */
export const roleLabel = (role: LessonSectionRole, has3d: boolean) =>
  role === 'explore' && !has3d ? 'Explore' : ROLE_LABELS[role];

export interface ParsedLessonPrompt {
  readonly audience?: string;
  readonly minutes?: number;
  readonly language?: LessonLanguage;
}

const ORDINAL = '(1st|2nd|3rd|4th|first|second|third|fourth|final)';

/** Reads class/year, class length and teaching language from the prompt, when it names them. */
export function parseLessonPrompt(prompt: string): ParsedLessonPrompt {
  const text = prompt.replace(/\s+/g, ' ').trim();
  let audience: string | undefined;
  const cls = text.match(
    /\b(?:class|std\.?|standard)\s*(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?\b/i,
  );
  const grade = text.match(/\bgrade\s*(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?\b/i);
  const year = text.match(new RegExp(`\\b${ORDINAL}[- ]year\\b((?:\\s+[a-z&][a-z&.]*){0,3})`, 'i'));
  const level = text.match(
    /\b(undergraduates?|postgraduates?|high school|middle school|primary school|ug|pg|b\.?tech|m\.?tech|b\.?sc|m\.?sc|b\.?com|mbbs|mba|ph\.?d|doctoral|master'?s|bachelor'?s|diploma|polytechnic|college|university)\b/i,
  );
  const semester = text.match(/\b(?:semester|sem)\s*(\d{1,2})\b/i);
  if (cls) audience = `Class ${cls[1]}${cls[2] ? `–${cls[2]}` : ''}`;
  else if (grade) audience = `Grade ${grade[1]}${grade[2] ? `–${grade[2]}` : ''}`;
  else if (year) {
    const rest = (year[2] ?? '')
      .trim()
      .split(' ')
      .map((word) => word.replace(/\.+$/, (dots) => (/\.[a-z]/i.test(word) ? dots : '')))
      .filter((word) => word && !/^(students?|learners?|class|in|for|with|and|the|a|using|my|on)$/i.test(word))
      .join(' ');
    audience = `${year[1]!
      .replace(/^first$/i, '1st')
      .replace(/^second$/i, '2nd')
      .replace(/^third$/i, '3rd')} year${rest ? ` ${rest}` : ''}`;
  } else if (semester) audience = `Semester ${semester[1]}`;
  else if (level)
    audience = level[1]!
      .replace(/^ug$/i, 'Undergraduate')
      .replace(/^pg$/i, 'Postgraduate')
      .replace(/^(college|university)$/i, (w) => `${w[0]!.toUpperCase()}${w.slice(1).toLowerCase()} students`)
      .replace(/^(master'?s|doctoral|ph\.?d)$/i, 'Postgraduate')
      .replace(/^bachelor'?s$/i, 'Undergraduate');

  const minutesMatch = text.match(/\b(\d{2,3})\s*-?\s*(?:min|mins|minutes?)\b/i);
  const hourMatch = text.match(/\b(?:an?|one|1)\s*(?:-|\s)?hour\b/i);
  const minutes = minutesMatch
    ? Math.min(180, Math.max(10, Number(minutesMatch[1])))
    : hourMatch
      ? 60
      : undefined;

  const language = detectLessonLanguage(text);

  return {
    ...(audience ? { audience } : {}),
    ...(minutes ? { minutes } : {}),
    ...(language ? { language } : {}),
  };
}

const LANGUAGE_WORDS: [RegExp, LessonLanguage][] = [
  [/\b(?:in|using)\s+english\b/i, 'en'],
  [/\b(?:in|using)\s+hindi\b|हिन्दी|हिंदी/i, 'hi'],
  [/\b(?:in|using)\s+marathi\b|मराठी/i, 'mr'],
  [/\b(?:in|using)\s+telugu\b/i, 'te'],
  [/\b(?:in|using)\s+tamil\b/i, 'ta'],
  [/\b(?:in|using)\s+kannada\b/i, 'kn'],
  [/\b(?:in|using)\s+gujarati\b/i, 'gu'],
  [/\b(?:in|using)\s+(?:bengali|bangla)\b/i, 'bn'],
  [/\b(?:in|using)\s+malayalam\b/i, 'ml'],
  [/\b(?:in|using)\s+punjabi\b/i, 'pa'],
  [/\b(?:in|using)\s+(?:odia|oriya)\b/i, 'or'],
  [/\b(?:in|using)\s+(?:indonesian|bahasa indonesia)\b/i, 'id'],
  [/\b(?:in|using)\s+(?:malay|bahasa melayu)\b/i, 'ms'],
];
/** A prompt written in a language's own script means that language. Devanagari reads as Hindi. */
const LANGUAGE_SCRIPTS: [RegExp, LessonLanguage][] = [
  [/[\u0B00-\u0B7F]/, 'or'],
  [/[\u0C00-\u0C7F]/, 'te'],
  [/[\u0B80-\u0BFF]/, 'ta'],
  [/[\u0C80-\u0CFF]/, 'kn'],
  [/[\u0A80-\u0AFF]/, 'gu'],
  [/[\u0980-\u09FF]/, 'bn'],
  [/[\u0D00-\u0D7F]/, 'ml'],
  [/[\u0A00-\u0A7F]/, 'pa'],
  [/[\u0900-\u097F]/, 'hi'],
];

/** The teaching language a prompt names ("in Tamil") or is written in, if any. */
export function detectLessonLanguage(text: string): LessonLanguage | undefined {
  return (
    LANGUAGE_WORDS.find(([pattern]) => pattern.test(text))?.[1] ??
    LANGUAGE_SCRIPTS.find(([pattern]) => pattern.test(text))?.[1]
  );
}

/** `private:<uuid>` (your library), `asset:<uuid>` (workspace) or `sketchfab:<uid>`. */
export const wizardModelReference = z
  .string()
  .regex(/^(?:(?:private|asset):[a-f0-9-]{36}|sketchfab:[a-f0-9]{32})$/i);

export interface WizardModel {
  readonly reference: string;
  readonly title: string;
  readonly source: 'library' | 'workspace' | 'sketchfab';
  /** Hotspots already authored for it; Sketchfab models have none until annotated here. */
  readonly hotspots: number;
  readonly thumbnailUrl?: string | null;
  readonly author?: string;
  readonly license?: string;
  /** CC "ND": may be shown, not annotated or adapted. */
  readonly noDerivatives?: boolean;
  /** CC "NC": fine for class, not for sale on the marketplace. */
  readonly nonCommercial?: boolean;
  readonly suggested?: boolean;
  /** Already stored in MSS. A model picked from Sketchfab is saved there when the step is confirmed. */
  readonly inMss?: boolean;
  /** The catalog reference it was picked as, kept after saving to MSS gives it a new reference. */
  readonly pickedAs?: string;
  /** The planned model ("Telescope") this pick fills, when picked step by step. */
  readonly pickedFor?: string;
}


/**
 * How many 3D models a class can hold: one per 10 minutes, from 1 up to 7. Each model gets its
 * own explore section, so this keeps every section long enough to explore, and the outline
 * (hook, explores, teach-back, check) within its 10 sections.
 */
export const MAX_LESSON_MODELS = 7;
export function maxModelsFor(minutes: number | null | undefined): number {
  if (!minutes) return MAX_LESSON_MODELS;
  return Math.min(MAX_LESSON_MODELS, Math.max(1, Math.floor(minutes / 10)));
}

/** What the lesson is for: the objective and subject the teacher picked in the Format step. */
/** What students should be able to do (one or more objectives) and the subject. Older sessions
 * saved a single `objective`; it is read as a list of one. */
export const lessonGoalSchema = z.preprocess(
  (value) => {
    if (value && typeof value === 'object' && 'objective' in value && !('objectives' in value)) {
      const { objective, ...rest } = value as { objective?: unknown };
      return { ...rest, objectives: objective ? [objective] : [] };
    }
    return value;
  },
  z
    .object({
      ...designFields,
      focusProvenance: aiGenerationProvenanceSchema.optional(),
      objectives: z.array(z.string().trim().min(1).max(200)).min(1).max(8),
      subject: z.string().trim().min(1).max(80),
    })
    .strict()
    .refine(g => !g.bloomLevels || g.bloomLevels.length === g.objectives.length,
      'Each learning objective needs a Bloom level.'),
);
export type LessonGoal = z.output<typeof lessonGoalSchema>;

/**
 * The band a presentation flow is written for: school up to class 8, school class 9–12, or
 * college and university (`higher`).
 */
export function flowBandFor(audience: string | null | undefined): '6–8' | '9–12' | 'higher' {
  const text = audience ?? '';
  const n = text.match(/\b(?:class|grade|std|standard)\s*(\d{1,2})\b/i);
  if (n) return Number(n[1]) <= 8 ? '6–8' : '9–12';
  if (
    /\b(college|university|undergrad\w*|postgrad\w*|ug|pg|b\.?tech|m\.?tech|b\.?sc|m\.?sc|b\.?com|mbbs|mba|ph\.?d|doctoral|master'?s|bachelor'?s|engineering|degree|diploma|polytechnic|semester|sem|lecture)\b/i.test(text) ||
    /\b(?:1st|2nd|3rd|4th|first|second|third|fourth|final)[- ]year\b/i.test(text)
  )
    return 'higher';
  // "Year 7" (UK and Australian schools) counts like a class number.
  const y = text.match(/\byear\s*(\d{1,2})\b/i);
  if (y) return Number(y[1]) <= 8 ? '6–8' : '9–12';
  return '6–8';
}

export const outlineRequestSchema = z
  .object({
    flow: flowSchema.optional(),
    goal: lessonGoalSchema.optional(),
    prompt: z.string().trim().min(3).max(2000),
    format: z.enum(['presentation', 'document']),
    audience: z.string().trim().min(2).max(200),
    minutes: z.number().int().min(10).max(180),
    language: lessonLanguageSchema,
    models: z
      .array(z.object({ reference: wizardModelReference, title: z.string().max(200) }).strict())
      .max(MAX_LESSON_MODELS),
    /** The teacher's reference material (My sources); the plan draws on it. */
    sourceIds: z.array(z.string().uuid()).max(20).optional(),
    /** Board, subject and book the teacher named; decides which textbooks are searched. */
    curriculum: lessonCurriculumSchema.optional(),
    /** A change the teacher asked for in their own words, applied to `previous`. */
    feedback: z.string().trim().min(1).max(1000).optional(),
    previous: z.lazy(() => lessonOutlineSchema).optional(),
  })
  .strict();
export type OutlineRequest = z.infer<typeof outlineRequestSchema>;

export const outlineSectionSchema = z
  .object({
    role: z.enum(lessonSectionRoles),
    bloomLevel: z.enum(bloomLevels).optional(),
    teachingStage: z.object({
      kind: flowSchema.shape.kind,
      index: z.number().int().min(0).max(6),
    }).strict().optional(),
    title: z.string().trim().min(3).max(160),
    summary: z.string().trim().min(3).max(400),
    minutes: z.number().int().min(1).max(180),
    modelReference: wizardModelReference.nullable().default(null),
  })
  .strict();
export type OutlineSection = z.infer<typeof outlineSectionSchema>;

export const lessonOutlineSchema = z
  .object({
    outlineProvenance: aiGenerationProvenanceSchema.optional(),
    title: z.string().trim().min(3).max(200),
    sections: z.array(outlineSectionSchema).min(3).max(10),
  })
  .strict();
export type LessonOutline = z.infer<typeof lessonOutlineSchema>;

/** The confirmed outline as sent with "Confirm and create lesson". */
export const confirmedOutlineSchema = lessonOutlineSchema
  .extend({
    format: z.enum(['presentation', 'document']),
    language: lessonLanguageSchema,
    models: outlineRequestSchema.shape.models,
    /** The teacher's objectives and subject, saved on the lesson. */
    goal: lessonGoalSchema.optional(),
    curriculum: lessonCurriculumSchema.optional(),
  })
  .strict();
export type ConfirmedOutline = z.infer<typeof confirmedOutlineSchema>;

/**
 * Outline rules: sections add up to the class length, the lesson opens with a hook and ends on a
 * check, every 3D-explore section names one of the chosen models, and there is at least one 3D
 * section plus one flipped or check section. Without any model (none fits the topic, or the teacher
 * wants none) the explore section studies pictures and examples instead. Returns the problems, empty when the outline is valid.
 */
export function outlineProblems(
  outline: Pick<LessonOutline, 'sections'>,
  minutes: number,
  references: readonly string[],
): string[] {
  const problems: string[] = [];
  const total = outline.sections.reduce((sum, section) => sum + section.minutes, 0);
  if (total !== minutes)
    problems.push(
      total > minutes
        ? `The plan runs ${total - minutes} min over the ${minutes}-minute class.`
        : `The plan is ${minutes - total} min short of the ${minutes}-minute class.`,
    );
  if (outline.sections[0]?.role !== 'hook') problems.push('Start with a hook.');
  if (outline.sections.at(-1)?.role !== 'check') problems.push('End with a check.');
  if (references.length && !outline.sections.some((section) => section.role === 'explore'))
    problems.push('Include at least one 3D explore section.');
  if (!outline.sections.some((section) => section.role === 'flipped' || section.role === 'check'))
    problems.push('Include a flipped or check section.');
  const known = new Set(references.map((reference) => reference.toLowerCase()));
  for (const section of outline.sections) {
    if (references.length && section.role === 'explore' && !section.modelReference)
      problems.push(`“${section.title}” needs a 3D model.`);
    if (section.modelReference && !known.has(section.modelReference.toLowerCase()))
      problems.push(`“${section.title}” uses a model that was not chosen.`);
  }
  return problems;
}

/** Start/end minute labels for the timeline ("0–5", "5–15", …). */
export function outlineTimes(sections: readonly { minutes: number }[]): [number, number][] {
  let start = 0;
  return sections.map((section) => {
    const range: [number, number] = [start, start + section.minutes];
    start += section.minutes;
    return range;
  });
}

/**
 * A sound outline without AI: hook, one 3D explore per model, flipped, check. Used when the AI
 * service is unavailable and as the "Reset times" baseline proportions.
 */
export function fallbackOutline(input: OutlineRequest): LessonOutline {
  const topic = input.prompt
    .replace(/^(?:teach|explain|create a lesson on|lesson on)\s+/i, '')
    .trim();
  const title = topic.charAt(0).toUpperCase() + topic.slice(1, 200);
  const models = input.models;
  if(input.flow && input.format==='presentation'){
    const flow=input.flow;
    const {kind}=flow;
    const stages=flows[kind].slice(1);
    const duration=splitMinutes(input.minutes,stages.map(()=>1));
    return {title,sections:stages.map((purpose,i)=>{
      const model=i>0&&i<5?models[(i-1)%models.length]:undefined;
      return {title:purpose,teachingStage: { kind, index: i },role:i===0?'hook':i===6?'check':model?'explore':'flipped',
        modelReference:model?.reference??null,minutes:duration[i]!,
        summary:flowSummary(flow,topic,i)};
    })};
  }
  // Proportions from the design: 0–5 hook, 5–15 and 15–25 explore, 25–35 flipped, 35–40 check.
  const explores: OutlineSection[] = models.length
    ? models.map((model) => ({
        role: 'explore',
        title: `Explore: ${model.title}`.slice(0, 160),
        summary: 'Open each numbered hotspot in order and ask the class about it.',
        minutes: 1,
        modelReference: model.reference,
      }))
    : [
        {
          role: 'explore',
          title: `Look closely: ${topic}`.slice(0, 160),
          summary: 'Study pictures and real examples together, and name the key parts and ideas.',
          minutes: 1,
          modelReference: null,
        },
      ];
  const weights = [5, ...explores.map(() => 20 / explores.length), 10, 5];
  const minutes = splitMinutes(input.minutes, weights);
  const sections: OutlineSection[] = [
    {
      role: 'hook',
      title: `Why ${topic.slice(0, 120)} matters`,
      summary: 'A short opener: one surprising fact and one question everyone answers.',
      minutes: minutes[0]!,
      modelReference: null,
    },
    ...explores.map((section, index) => ({ ...section, minutes: minutes[index + 1]! })),
    {
      role: 'flipped',
      title: 'Teach it back',
      summary: `Pairs explain the idea ${models.length ? 'using the 3D model' : 'in their own words'}, then take one question from the class.`,
      minutes: minutes[explores.length + 1]!,
      modelReference: null,
    },
    {
      role: 'check',
      title: 'Exit ticket: quick check',
      summary: 'A few quick questions to see what stuck.',
      minutes: minutes[explores.length + 2]!,
      modelReference: null,
    },
  ];
  return { title, sections };
}

/** Splits a class length by weight into whole minutes (each ≥ 1) that add up exactly. */
export function splitMinutes(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const parts = weights.map((w) => Math.max(1, Math.floor((total * w) / sum)));
  let diff = total - parts.reduce((a, b) => a + b, 0);
  // Hand leftover minutes to the biggest sections first; take overflow from them too.
  const order = parts.map((_, i) => i).sort((a, b) => weights[b]! - weights[a]!);
  for (let i = 0; diff !== 0 && i < 1000; i += 1) {
    const at = order[i % order.length]!;
    if (diff > 0) {
      parts[at]! += 1;
      diff -= 1;
    } else if (parts[at]! > 1) {
      parts[at]! -= 1;
      diff += 1;
    }
  }
  return parts;
}

/* ——— The conversation ————————————————————————————————————————————————————————————— */

export type LessonFormat = 'presentation' | 'document';

/** What LessonCloud knows about the lesson so far. `null` means the teacher hasn't said. */
export const lessonBriefSchema = z
  .object({
    flow: flowSchema.optional(),
    goal: lessonGoalSchema.optional(),
    topic: z.string().trim().min(2).max(300),
    audience: z.string().trim().min(2).max(200).nullable(),
    minutes: z.number().int().min(10).max(180).nullable(),
    language: lessonLanguageSchema.nullable(),
    format: z.enum(['presentation', 'document']).nullable(),
    curriculum: lessonCurriculumSchema.optional(),
  })
  .strict();
export type LessonBrief = z.infer<typeof lessonBriefSchema>;
export type BriefField = 'audience' | 'minutes' | 'language' | 'format';

export const lessonTurnStages = ['start', 'details', 'models', 'outline', 'built'] as const;
export type LessonTurnStage = (typeof lessonTurnStages)[number];

export const lessonTurnRequestSchema = z
  .object({
    message: z.string().trim().min(1).max(2000),
    stage: z.enum(lessonTurnStages),
    brief: lessonBriefSchema.optional(),
    /** What is on the teacher's screen, so a question can be answered about it. */
    context: z
      .object({
        title: z.string().max(200).optional(),
        sections: z
          .array(z.object({ title: z.string().max(200), minutes: z.number() }).strict())
          .max(12)
          .optional(),
        models: z.array(z.string().max(300)).max(MAX_LESSON_MODELS).optional(),
        history: z
          .array(z.object({ role: z.enum(['teacher', 'leo']), text: z.string().max(600) }).strict())
          .max(8)
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type LessonTurnRequest = z.infer<typeof lessonTurnRequestSchema>;

export const lessonIntents = ['details', 'search', 'revise', 'build', 'question'] as const;
export type LessonIntent = (typeof lessonIntents)[number];

/**
 * What happens after a turn:
 * - ask: show the details card for the fields in `ask`
 * - find_models: search the libraries (with `searchTerms`) and offer models
 * - draft_outline: plan the class with the chosen models
 * - revise_outline: re-plan, applying the teacher's words as feedback
 * - build: create the lesson from the outline on screen
 * - revise_lesson: change the finished lesson
 * - reply: just answer; nothing changes
 */
export type LessonTurnAction =
  'ask' | 'find_models' | 'draft_outline' | 'revise_outline' | 'build' | 'revise_lesson' | 'reply';

export interface LessonTurn {
  readonly reply: string;
  readonly brief: LessonBrief;
  readonly action: LessonTurnAction;
  readonly ask: readonly BriefField[];
  readonly searchTerms: string;
  readonly mode: 'ai' | 'rules';
  /** Web pages the reply was written from. */
  readonly links?: readonly { readonly label: string; readonly href: string }[];
}

/** "slides", "deck" → presentation; "handout", "worksheet", "notes" → document. */
export function detectFormat(text: string): LessonFormat | undefined {
  if (/\b(slides?|slide ?deck|deck|presentation|ppt|powerpoint|project(?:or)?)\b/i.test(text))
    return 'presentation';
  if (/\b(document|handout|worksheet|notes|reading|doc|pdf|flipped at home)\b/i.test(text))
    return 'document';
  return undefined;
}

/** The topic in the teacher's words, without the verb, class, length or language. */
/** Cuts text to at most `max` characters at a word boundary. */
function clip(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.5 ? cut.slice(0, space) : cut.slice(0, max)).replace(/[\s,.;:–-]+$/, '');
}

/**
 * A short lesson topic from the teacher's request, for titles and the template outline. A quoted
 * chapter or lesson name wins ("Exploring Magnets"); otherwise the request's first clause, without
 * instructions such as the class, length, board or format.
 */
export function topicFromPrompt(prompt: string): string {
  const flat = prompt.replace(/\s+/g, ' ').trim();
  // 1. A quoted name: “…”, "…" or ‘…’ of two to eighty characters, preferring one after "chapter".
  const quotes = [...flat.matchAll(/["“‘']([^"”’']{2,80})["”’']/g)].map((m) => ({
    text: m[1]!.trim(),
    before: flat.slice(Math.max(0, m.index! - 30), m.index!),
  }));
  const quoted =
    quotes.find((q) => /chapter|unit|lesson|topic|title/i.test(q.before)) ??
    quotes.find((q) => q.text.split(' ').length >= 2);
  if (quoted && /[a-z]/i.test(quoted.text)) {
    const text = quoted.text.replace(/[.,;:]+$/, '');
    return clip(text.charAt(0).toUpperCase() + text.slice(1), 80);
  }
  // 2. The request's first clause, without instructions.
  const topic = flat
    // Stop at the first sentence or an instruction that follows the topic.
    .split(/(?<=[a-z0-9)])\.\s|\s(?:grounded in|based on|aligned to|aligned with|following)\s|[,;]\s*(?:cover|covering|include|including|embed|with|using|break)\b/i)[0]!
    .replace(
      /^(?:please\s+)?(?:(?:can you|could you|i want to|i need to|help me)\s+)?(?:teach(?:ing)?|explain|create|make|build|plan|prepare|design|write)\s+(?:(?:a|an|my)\s+)?(?:(?:\d+[- ]?min(?:ute)?s?|short|quick|full)\s+)?(?:(?:interactive|engaging|fun|simple)\s+)*(?:(?:presentation|lesson|class|slides?|deck|session)\s+)*(?:(?:on|about|for|covering)\s+)?/i,
      '',
    )
    .replace(/^(?:(?:interactive|engaging)\s+)?(?:presentation|lesson|slides?|deck)\s+(?:lesson\s+)?(?:(?:on|about|for)\s+)?/i, '')
    .replace(
      /\b(?:for|to)\s+(?:class|grade|std\.?|standard)\s*\d{1,2}(?:\s*(?:-|–|to)\s*\d{1,2})?\b/gi,
      '',
    )
    .replace(/\b(?:class|grade)\s*\d{1,2}\b/gi, '')
    .replace(
      /\b(?:in|for|of)?\s*(?:a|an)?\s*\d{2,3}\s*-?\s*(?:min|mins|minutes?)(?:\s+(?:class|lesson|period))?\b/gi,
      '',
    )
    .replace(/\s+(?:to|for)\s+[^,.;]*?\b(?:students|learners|pupils|kids|children|beginners)\b.*$/i, '')
    .replace(/\((?:cbse|icse|ncert|ib|igcse|state board)[^)]*\)/gi, '')
    .replace(/\b(?:cbse|icse|ncert)\b/gi, '')
    .replace(/\bchapter\s*\d+\s*[:.–-]?\s*/gi, '')
    .replace(/\b(?:in|using)\s+(?:hindi|odia|oriya|english|marathi|telugu|tamil|kannada|gujarati|bengali|bangla|malayalam|punjabi|indonesian|malay)\b/gi, '')
    .replace(/\b(?:as|in)\s+(?:a\s+)?(?:slides?|presentation|deck|document|handout)\b/gi, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, '')
    .trim();
  const text = topic.length >= 3 ? topic : flat;
  return clip(text.charAt(0).toUpperCase() + text.slice(1), 80);
}

const REQUEST_WORDS = new Set(
  ('please can could you i we want need would like to help me us let lets hey hi leo a an the my our new next another some one just ' +
    'teach create make build plan prepare design generate write start give do ' +
    'lesson lessons class classes lecture presentation slide slides deck worksheet handout document session quiz topic something ' +
    'interactive engaging fun simple short quick full 3d ai for on about with in of and students learners kids today tomorrow now ' +
    'min mins minute minutes hour hours grade std standard').split(' '),
);
/** True when a request for a lesson never says what it is about: "create a lesson for class 8". */
export function lacksTopic(prompt: string): boolean {
  const { audience } = parseLessonPrompt(prompt);
  let text = prompt.toLowerCase();
  if (audience) text = text.replace(audience.toLowerCase(), ' ');
  const words = text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return words.every((word) => REQUEST_WORDS.has(word) || /^\d+(st|nd|rd|th|min|mins)?$/.test(word));
}

/**
 * A request to build a simulation ("simulate a pendulum", "make a 3D animation of the water cycle").
 * `topic` is false when it never says of what. A lesson that contains a simulation is a lesson.
 */
export function simulationRequest(prompt: string): { topic: boolean } | null {
  const text = prompt.replace(/\s+/g, ' ').trim().toLowerCase();
  if (/\b(lessons?|lecture|presentation|slides?|deck|worksheet|handout|quiz|teach|teaching)\b/.test(text)) return null;
  const names = /\b(simulations?|simulators?|(3d|interactive) (scene|animation|experiment)|virtual (lab|experiment))\b/;
  const polite = text.replace(/^(please |leo,? |hey |hi )*(can|could|will|would) you (please )?/, '').replace(/^(i want|i need|i'd like|i would like|let'?s|help me)( you)?( to)? /, '');
  if (/^(what|why|how|who|when|where|which|is|are|do|does|did|should)\b/.test(polite)) return null;
  const verb = /\b(simulate|animate)\b/.test(polite);
  const makes = /\b(create|make|build|design|generate|show|give|open|start)\b/.test(polite);
  if (!verb && !(names.test(polite) && (makes || /^(an? |the )?([\w'-]+ ){0,4}(simulation|simulator)\b/.test(polite)))) return null;
  const rest = polite
    .replace(names, ' ')
    .match(/[\p{L}\p{M}\p{N}]+/gu)
    ?.filter((word) => !SIMULATION_WORDS.has(word));
  return { topic: !!rest?.length };
}
const SIMULATION_WORDS = new Set(
  ('a an the of for to in on with and me my us some something new please create make build design generate show give open start ' +
    'simulate animate simulation simulations simulator 3d interactive scene animation experiment virtual lab stuff kind thing like it this that').split(' '),
);

export type PromptIntent = 'lesson' | 'simulation' | 'model' | 'find' | 'help' | 'chat';

/**
 * What a first message asks for, from its words alone. `sure` means no AI needs to be asked: a
 * greeting, or a plain request for a lesson. Everything else is a best guess for when AI is away.
 */
export function promptIntent(prompt: string): { intent: PromptIntent; sure: boolean } {
  const text = prompt.replace(/\s+/g, ' ').trim().toLowerCase();
  if (/^(hi+|hello|hey|namaste|good (morning|afternoon|evening)|thanks?|thank you|ok(ay)?)\b[^a-z0-9]*(leo|there)?[^a-z0-9]*$/.test(text))
    return { intent: 'chat', sure: true };
  const simulation = simulationRequest(prompt);
  if (simulation) return { intent: 'simulation', sure: !/\b(this|that|it|these|those)\b/.test(text) };
  const { audience, minutes } = parseLessonPrompt(prompt);
  // "Make a lesson on that" needs the conversation to say what "that" is.
  const pointsBack = /\b(this|that|it|same|these|those)\b/.test(text);
  const makes =
    /\b(create|make|build|plan|prepare|design|generate|write)\b.*\b(lesson|class|lecture|presentation|slides?|deck|worksheet|handout|document|session)\b/.test(text) &&
    !/^(how|why|what|when|should|is|are|do|does)\b/.test(text);
  const asks =
    /\?\s*$/.test(text) ||
    /^(what|why|how|who|when|where|which|is|are|do|does|did|can|could|should|would|tell me|explain|give me|suggest)\b/.test(text);
  if (makes) return { intent: 'lesson', sure: !pointsBack && !lacksTopic(prompt) };
  if (/\b(how do i|how to use|help me use|where is|what is lessoncloud)\b/.test(text)) return { intent: 'help', sure: false };
  if (/\b(find|search|show|open)\b.*\b(my|saved|old|existing)\b.*\b(lesson|lessons|material)s?\b/.test(text))
    return { intent: 'find', sure: false };
  if (
    /\b(3d|three[- ]d|model|glb|annotat|label|hotspot|sketchfab)\w*/.test(text) &&
    !/\b(lesson|teach|class|grade|lecture|presentation|slides|worksheet|quiz)\b/.test(text)
  )
    return { intent: 'model', sure: false };
  if (!pointsBack && !lacksTopic(prompt) && (/^teach\b/.test(text) || ((audience || minutes) && !/\?\s*$/.test(text) && !/^(what|why|how|who|when|which|should|is|are|do|does)\b/.test(text))))
    return { intent: 'lesson', sure: true };
  return { intent: asks ? 'chat' : 'lesson', sure: false };
}

/** Reads an intent from plain words when no AI is available. */
export function ruleIntent(message: string, stage: LessonTurnStage): LessonIntent {
  const text = message.trim().toLowerCase();
  if (
    /^(yes|yep|ok(ay)?|sure|go( ahead)?|do it|looks good|perfect|great|fine|build( it)?|create( it)?|make it so|confirm(ed)?)\b[.!]*$/.test(
      text,
    ) ||
    /\b(build|create) (it|the lesson)\b/.test(text)
  )
    // On a finished lesson "great" is only an acknowledgement: there is nothing left to confirm.
    return stage === 'outline' ? 'build' : stage === 'built' ? 'question' : 'details';
  if (stage === 'built' && /^(thanks|thank you|hi|hello|hey|nice|wow|cool)\b[^.?]{0,30}[.!]*$/.test(text))
    return 'question';
  if (
    /\b(find|search|show|another|different|other|swap|replace)\b.*\bmodels?\b|\bmodels? (of|for|with)\b/.test(
      text,
    )
  )
    return 'search';
  if (/\?\s*$/.test(text) && !/^(can|could) you (make|add|change|remove|swap)/.test(text))
    return 'question';
  return stage === 'outline' || stage === 'built' ? 'revise' : 'details';
}

/** What the AI may say a message is. Never "build": only the teacher's own words or click start one. */
export const lessonReadings = ['question', 'change', 'search'] as const;
export type LessonReading = (typeof lessonReadings)[number];

/**
 * The final intent, from the rules' reading and the AI's. A clear go-ahead stays with the rules,
 * and a missing or unusable AI reading leaves the rules' answer in place.
 */
export function settleIntent(
  rules: LessonIntent,
  reading: LessonReading | null,
  stage: LessonTurnStage,
): LessonIntent {
  if (rules === 'build' || !reading) return rules;
  if (reading === 'question') return 'question';
  if (reading === 'search') return 'search';
  return stage === 'outline' || stage === 'built' ? 'revise' : 'details';
}

const BRIEF_FIELDS: readonly BriefField[] = ['audience', 'minutes', 'language', 'format'];

/**
 * Trusted next step. The class and its length must come from the teacher, so they are asked when
 * missing; language and format have sensible defaults and are only shown alongside them. Once
 * there is an outline, a changed class, length, language or format re-plans it.
 */
export function nextLessonStep(
  stage: LessonTurnStage,
  before: LessonBrief | undefined,
  after: LessonBrief,
  intent: LessonIntent,
): { action: LessonTurnAction; ask: BriefField[] } {
  // A finished lesson is only rewritten when a change was asked for; a question is just answered.
  if (stage === 'built')
    return { action: intent === 'question' ? 'reply' : 'revise_lesson', ask: [] };
  const missing = !after.audience || !after.minutes;
  const ask = missing ? BRIEF_FIELDS.filter((field) => after[field] === null) : [];
  const changed = !!before && BRIEF_FIELDS.some((field) => before[field] !== after[field]);
  if (missing) return { action: 'ask', ask };
  if (stage === 'start' || stage === 'details')
    return { action: intent === 'question' ? 'reply' : 'find_models', ask };
  if (stage === 'models') {
    if (intent === 'search') return { action: 'find_models', ask };
    if (intent === 'build') return { action: 'draft_outline', ask };
    return { action: 'reply', ask };
  }
  if (intent === 'search') return { action: 'find_models', ask };
  if (intent === 'build' && !changed) return { action: 'build', ask };
  if (intent === 'question' && !changed) return { action: 'reply', ask };
  return { action: 'revise_outline', ask };
}

/** Merges what the teacher just said into the brief; anything they didn't mention is kept. */
export function mergeBrief(
  brief: LessonBrief | undefined,
  message: string,
  topic?: string,
): LessonBrief {
  const parsed = parseLessonPrompt(message);
  return {
    topic: brief?.topic ?? topic ?? topicFromPrompt(message),
    audience: parsed.audience ?? brief?.audience ?? null,
    minutes: parsed.minutes ?? brief?.minutes ?? null,
    language: parsed.language ?? brief?.language ?? null,
    format: detectFormat(message) ?? brief?.format ?? null,
    ...((brief?.curriculum ?? curriculumFromPrompt(message))
      ? { curriculum: brief?.curriculum ?? curriculumFromPrompt(message) }
      : {}),
  };
}

const SUBJECTS =
  'science|mathematics|maths|math|physics|chemistry|biology|english|hindi|odia|sanskrit|social science|social studies|history|geography|civics|economics|computer science|evs|environmental studies|accountancy|business studies';

/**
 * Board, subject, chapter and textbook named in a request, e.g. "Class 6 Science (CBSE), Chapter 4:
 * "Exploring Magnets", grounded in the NCERT textbook Curiosity". Undefined when none is named.
 */
export function curriculumFromPrompt(prompt: string): LessonCurriculum | undefined {
  const text = prompt.replace(/\s+/g, ' ');
  const out: LessonCurriculum = {};
  const board = text.match(/\b(CBSE|ICSE|ISC|IGCSE|IB|NIOS|CHSE|BSE Odisha|State Board)\b/i);
  if (board) out.board = /state board/i.test(board[1]!) ? 'State Board' : board[1]!.toUpperCase().replace('BSE ODISHA', 'BSE Odisha');
  const subject =
    text.match(new RegExp(`\\b(?:class|grade|std\\.?|standard)\\s*\\d{1,2}\\s+(${SUBJECTS})\\b`, 'i')) ??
    text.match(new RegExp(`\\b(${SUBJECTS})\\s*\\((?:cbse|icse|ncert|ib|igcse)`, 'i'));
  if (subject)
    out.subject = subject[1]!
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .replace(/^Maths?$/, 'Mathematics')
      .replace(/^Evs$/, 'EVS');
  const chapter = text.match(/\bchapter\s*(\d{1,3}|[ivxlc]{1,6})\b/i);
  if (chapter) out.chapter = chapter[1]!.toUpperCase().replace(/^(\d+)$/, '$1');
  const titled = text.match(/\bchapter\s*(?:\d{1,3}|[ivxlc]{1,6})\s*[:.–-]?\s*["“‘']([^"”’']{2,120})["”’']/i);
  if (titled) out.chapterTitle = titled[1]!.trim().replace(/[.,;:]+$/, '');
  const publisher = text.match(/\b(NCERT|SCERT|Selina|S\.? ?Chand|RD Sharma|RS Aggarwal|Oxford|Cambridge)\b/i);
  const book = text.match(/\btextbook\s+(?:called\s+|titled\s+|named\s+)?["“]?([A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*){0,4})/);
  if (book || publisher) {
    const name = [publisher?.[1]?.replace(/^ncert$/i, 'NCERT').replace(/^scert$/i, 'SCERT'), book?.[1]]
      .filter(Boolean)
      .join(' ');
    if (name) out.textbook = name.slice(0, 160);
  }
  return Object.keys(out).length ? out : undefined;
}

/* ——— Saved conversations ————————————————————————————————————————————————————————— */

/**
 * A lesson conversation as saved on its thread, so it shows in history and can be continued.
 * It is the client's own record: nothing in it is trusted for generation — the confirmed outline
 * is checked again when the lesson is built.
 */
export const lessonSessionSchema = z
  .object({
    entries: z.array(z.record(z.string(), z.unknown())).max(300),
    brief: lessonBriefSchema.nullable(),
    chosen: z
      .array(
        z.object({ reference: wizardModelReference, title: z.string().max(300) }).passthrough(),
      )
      .max(MAX_LESSON_MODELS),
    sources: z
      .array(z.object({ id: z.string().uuid(), title: z.string().max(300) }).strict())
      .max(20)
      .default([]),
    outline: z.lazy(() => lessonOutlineSchema).nullable(),
    baseline: z.array(outlineSectionSchema).max(10).nullable(),
    outlineMode: z.enum(['ai', 'template']).nullable(),
    planId: z.string().max(64).default(''),
  })
  .strict();
export type LessonSessionState = z.infer<typeof lessonSessionSchema>;

export type LessonSessionStatus = 'started' | 'outline' | 'building' | 'stopped' | 'ready';

export interface LessonSessionSummary {
  readonly id: string;
  readonly title: string;
  readonly updatedAt: string;
  /** `lesson` conversations continue here; `chat` threads open in the lesson agent. */
  readonly kind: 'lesson' | 'chat';
  readonly status?: LessonSessionStatus;
  readonly planId?: string;
  readonly detail?: string;
}

/** Where a saved conversation got to, for the history list. */
export function lessonSessionStatus(
  session: Pick<LessonSessionState, 'entries' | 'outline' | 'planId'>,
): LessonSessionStatus {
  if (session.planId) return 'ready';
  if (session.entries.some((entry) => entry.kind === 'build')) return 'building';
  if (session.outline) return 'outline';
  return 'started';
}

/**
 * The 3D models a teacher names in the prompt, in their order, e.g. "Embed these 3D models …:
 * Compound microscope, Telescope, Magnifying glass" or "3D models of the heart, lungs and kidneys".
 * Empty when the prompt names none; the picker then searches the topic instead.
 */
export function modelSubjectsFromPrompt(prompt: string): string[] {
  const text = prompt.replace(/\s+/g, ' ');
  const lists: string[] = [];
  const patterns = [
    // "… models (with anything but a full stop) …: A, B, C."
    /\bmodels?\b[^.:;!?]{0,160}?:\s*([^.;!?\n]+)/gi,
    // "3D models of / showing / such as / like A, B and C"
    /\b(?:3d\s+)?models?\s+(?:of|showing|such as|like|for)\s+([^.;:!?\n]+)/gi,
  ];
  for (const pattern of patterns) for (const m of text.matchAll(pattern)) if (m[1]) lists.push(m[1]);
  const seen = new Set<string>();
  const subjects: string[] = [];
  for (const list of lists) {
    for (const raw of list.split(/,|;|\/|\band\b|\bor\b|&/i)) {
      const name = raw
        .replace(/\(.*?\)/g, ' ')
        .replace(/["“”'‘’]/g, '')
        .replace(/^\s*(?:a|an|the|each|one|two|three|four|five|its|their)\s+/i, '')
        .replace(/^\s*(?:3d\s+)?models?\s+(?:of\s+)?/i, '')
        .replace(/\s+(?:with|to|for|in|on|that|which|so)\b.*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
      const words = name.split(' ').length;
      if (name.length < 3 || name.length > 60 || words > 6) continue;
      if (/\b(?:hotspots?|labels?|questions?|class|lesson|minutes?|sections?|slides?|activity)\b/i.test(name)) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      subjects.push(name.charAt(0).toUpperCase() + name.slice(1));
      if (subjects.length === 8) return subjects;
    }
  }
  return subjects;
}
