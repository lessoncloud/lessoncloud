import { withTenant } from '@lessoncloud/db';
import { z } from 'zod';
import {
  LESSON_FOCUS_VERSION, bloomLevels, chooseTemplate, classificationSchema, classifyTopic, inferBloom,
  LESSON_CATEGORIES, PRESENTATION_TEMPLATES, presentationTemplateIds, topicFromPrompt,
  type BloomLevel, type LessonClassification, type PresentationTemplateId,
} from '@lessoncloud/types';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { aiConfig, chat, parseJsonAnswer } from '../../lib/ai';

/**
 * What a lesson is for: Leo suggests four to six learning objectives and a few subject names from
 * the teacher's prompt, for the teacher to pick from in the Format step. Without Leo, plain
 * objectives built from the topic and subjects guessed from its words are offered instead.
 */
const request = z
  .object({
    prompt: z.string().trim().min(2).max(4000),
    audience: z.string().trim().max(200).optional(),
  })
  .strict();

const answer = z.object({
  topics: z.array(z.string().trim().min(2).max(160)).min(1).max(5).optional().catch(undefined),
  templateId: z.enum(presentationTemplateIds).optional().catch(undefined),
  classification: classificationSchema.optional().catch(undefined),
  bloomLevels: z.array(z.enum(bloomLevels)).optional().catch(undefined),
  objectives: z.array(z.string().trim().min(8).max(200)).min(2).max(8),
  subjects: z.array(z.string().trim().min(2).max(60)).min(1).max(8),
});

const taxonomy = LESSON_CATEGORIES.map(c =>
  c.id + ': ' + c.subcategories.map(s => s.id).join(', ')).join('\n');

export type LessonFocus = {
  focusProvenance?: typeof LESSON_FOCUS_VERSION & { generatedAt: string };
  topics: string[];
  templateId: PresentationTemplateId;
  classification?: LessonClassification;
  bloomLevels: BloomLevel[];
  objectives: string[]; subjects: string[]; source: 'ai' | 'rules' };

const SUBJECT_WORDS: [RegExp, string][] = [
  [/\b(gear|lever|pulley|machine|engine|mechanic\w*|torque|thermodynamic\w*)/i, 'Mechanical engineering'],
  [/\b(circuit|voltage|current|electric\w*|magnet\w*)/i, 'Physics'],
  [/\b(force|motion|light|lens|sound|energy|telescope|microscope|optic\w*)/i, 'Physics'],
  [/\b(atom|molecul\w*|reaction|acid|element|compound|chemical)/i, 'Chemistry'],
  [/\b(cell|heart|plant|animal|organ|blood|digest\w*|fish|jellyfish|ecosystem|anatomy)/i, 'Biology'],
  [/\b(volcano|earth|rock|climate|river|map|continent|weather)/i, 'Geography'],
  [/\b(history|empire|ancient|fort|temple|king|war|freedom)/i, 'History'],
  [/\b(area|volume|triangle|circle|fraction|equation|geometry|algebra)/i, 'Mathematics'],
  [/\b(computer|code|program\w*|robot\w*|algorithm)/i, 'Computer science'],
];

function fallback(prompt: string): LessonFocus {
  const topic = topicFromPrompt(prompt).split(/[,.:;]/)[0]!.trim().slice(0, 80) || 'the topic';
  const subjects = [...new Set(SUBJECT_WORDS.filter(([re]) => re.test(prompt)).map(([, s]) => s))];
  return {
    topics: [topic],
    templateId: chooseTemplate('explore', prompt, false, prompt) ?? 'freeform',
    classification: classifyTopic(prompt),
    bloomLevels: ['Understand', 'Remember', 'Apply', 'Analyze', 'Evaluate', 'Create'],
    objectives: [
      `Explain how ${topic} works in their own words`,
      `Identify and name the main parts of ${topic}`,
      `Use ${topic} to solve a real-world problem`,
      `Analyze how two features of ${topic} are related`,
      `Evaluate a claim about ${topic} using evidence`,
      `Create a model that explains ${topic}`,
    ],
    subjects: subjects.length ? subjects.slice(0, 4) : ['Science', 'Social science', 'Mathematics'],
    source: 'rules',
  };
}

export function lessonFocusRoutes(app: ApiApp, env: ApiEnv) {
  app.get('/learning/lesson-wizard/categories', { preHandler: app.authenticate }, async request => {
    const rows = await withTenant(request.principal!.tenantId, db => db.$queryRaw<{
      id: string; label: string; emoji: string; subId: string; subLabel: string;
    }[]>`SELECT c.id, c.label, c.emoji, s.id AS subId, s.label AS subLabel
      FROM lesson_categories c JOIN lesson_subcategories s ON s.category_id=c.id
      ORDER BY c.sort_order, s.sort_order`);
    const categories = new Map<string, (typeof LESSON_CATEGORIES)[number]>();
    for (const row of rows) {
      // Only expose IDs accepted by the shared lesson schema.
      if (!classificationSchema.safeParse({ categoryId: row.id, subcategoryId: row.subId }).success) continue;
      const category = categories.get(row.id) ?? {
        id: row.id, label: row.label, emoji: row.emoji, subcategories: [],
      };
      category.subcategories.push({ id: row.subId, label: row.subLabel });
      categories.set(row.id, category);
    }
    return [...categories.values()];
  });
  app.post(
    '/learning/lesson-wizard/focus',
    { preHandler: app.authenticate, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request_) => {
      const { prompt, audience } = request.parse(request_.body);
      const rules = fallback(prompt);
      const ai = aiConfig(env, request_.principal!);
      if (!ai) return rules;
      try {
        const text = await chat(
          ai,
          [
            {
              role: 'system',
              content: [
                'You help a teacher in India plan one lesson. From their request, suggest what students should learn.',
                'Reply with JSON only: {"objectives":["…"],"subjects":["…"],"topics":["…"],"bloomLevels":["Understand"],"templateId":"freeform","classification":{"categoryId":"physics","subcategoryId":"optics"}}.',
                'Return 2–4 concise lesson topics, most relevant first. Keep subjects broader than topics.',
                'For each objective in order choose one exact Bloom level: ' + bloomLevels.join(', ') + '. Use the observable task. Include higher-order tasks when appropriate.',
                'Recommend the single best classroom template by ID based on the objective, evidence and topic. Options: ' +
                  PRESENTATION_TEMPLATES.map(t => t.id + ' = ' + t.headline).join(' | '),
                'Select one exact categoryId and one of its own subcategoryId values. Use only these pairs:\n' + taxonomy,
                '- objectives: 4 to 6 different learning objectives for this one lesson. Each starts with an observable verb ' +
                  '(Explain, Identify, Compare, Predict, Calculate, Design, Evaluate…), is specific to the topic, at most 16 words, ' +
                  'and suits the class level. Mix recall, understanding and application.',
                '- subjects: 2 to 5 school or college subject names this lesson could belong to, most likely first, ' +
                  'each one to three words ("Physics", "Mechanical engineering", "Biology").',
              ].join('\n'),
            },
            { role: 'user', content: `${audience ? `Class: ${audience}\n` : ''}${prompt}` },
          ],
          { json: true, maxTokens: 850, temperature: 0.3, timeoutMs: 25_000, feature: 'lesson_focus' },
        );
        const parsed = answer.safeParse(parseJsonAnswer(text));
        if (!parsed.success) return rules;
        const uniq = (xs: string[]) => [...new Map(xs.map((x) => [x.toLowerCase(), x])).values()];
        const objectives = uniq(parsed.data.objectives).slice(0, 6);
        const subjects = uniq(parsed.data.subjects).slice(0, 5);
        if (objectives.length < 2) return rules;
        const topics = uniq(parsed.data.topics ?? rules.topics);
        const bloom = objectives.map(o => parsed.data.bloomLevels?.[parsed.data.objectives.indexOf(o)] ?? inferBloom(o));
        return {
          objectives, subjects, topics, bloomLevels: bloom,
          focusProvenance: { ...LESSON_FOCUS_VERSION, generatedAt: new Date().toISOString() },
          classification: parsed.data.classification ?? classifyTopic(topics.join(' ')) ?? rules.classification,
          templateId: parsed.data.templateId ?? rules.templateId,
          source: 'ai' as const,
        } satisfies LessonFocus;
      } catch {
        return rules;
      }
    },
  );
}
