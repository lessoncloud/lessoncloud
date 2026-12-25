import { z } from 'zod';
import { topicFromPrompt } from '@lessoncloud/types';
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
  objectives: z.array(z.string().trim().min(8).max(200)).min(2).max(8),
  subjects: z.array(z.string().trim().min(2).max(60)).min(1).max(8),
});

export type LessonFocus = { objectives: string[]; subjects: string[]; source: 'ai' | 'rules' };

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
    objectives: [
      `Explain how ${topic} works in their own words`,
      `Identify and name the main parts of ${topic}`,
      `Use ${topic} to solve a real-world problem`,
      `Predict what changes when one part of ${topic} changes`,
    ],
    subjects: subjects.length ? subjects.slice(0, 4) : ['Science', 'Social science', 'Mathematics'],
    source: 'rules',
  };
}

export function lessonFocusRoutes(app: ApiApp, env: ApiEnv) {
  app.post(
    '/learning/lesson-wizard/focus',
    { preHandler: app.authenticate, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request_) => {
      const { prompt, audience } = request.parse(request_.body);
      const rules = fallback(prompt);
      const ai = aiConfig(env, request_.principal!.tenantId);
      if (!ai) return rules;
      try {
        const text = await chat(
          ai,
          [
            {
              role: 'system',
              content: [
                'You help a teacher in India plan one lesson. From their request, suggest what students should learn.',
                'Reply with JSON only: {"objectives":["…"],"subjects":["…"]}.',
                '- objectives: 4 to 6 different learning objectives for this one lesson. Each starts with an observable verb ' +
                  '(Explain, Identify, Compare, Predict, Calculate, Design, Evaluate…), is specific to the topic, at most 16 words, ' +
                  'and suits the class level. Mix recall, understanding and application.',
                '- subjects: 2 to 5 school or college subject names this lesson could belong to, most likely first, ' +
                  'each one to three words ("Physics", "Mechanical engineering", "Biology").',
              ].join('\n'),
            },
            { role: 'user', content: `${audience ? `Class: ${audience}\n` : ''}${prompt}` },
          ],
          { json: true, maxTokens: 500, temperature: 0.3, timeoutMs: 25_000 },
        );
        const parsed = answer.safeParse(parseJsonAnswer(text));
        if (!parsed.success) return rules;
        const uniq = (xs: string[]) => [...new Map(xs.map((x) => [x.toLowerCase(), x])).values()];
        const objectives = uniq(parsed.data.objectives).slice(0, 6);
        const subjects = uniq(parsed.data.subjects).slice(0, 5);
        if (objectives.length < 2) return rules;
        return { objectives, subjects, source: 'ai' as const } satisfies LessonFocus;
      } catch {
        return rules;
      }
    },
  );
}
