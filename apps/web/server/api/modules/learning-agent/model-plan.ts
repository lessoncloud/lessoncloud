import { z } from 'zod';
import { modelSubjectsFromPrompt, topicFromPrompt } from '@lessoncloud/types';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { aiConfig, chat, parseJsonAnswer } from '../../lib/ai';

/**
 * Which 3D models a lesson needs, so the wizard can find and add them one by one. Leo reads the
 * teacher's whole prompt; models the teacher named come first and are always kept. Without Leo,
 * or if its answer is unusable, the named models (or the topic) are used instead.
 */
const request = z
  .object({
    prompt: z.string().trim().min(2).max(4000),
    audience: z.string().trim().max(200).optional(),
    max: z.number().int().min(1).max(10).default(4),
  })
  .strict();

const answer = z.object({
  models: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(60),
        search: z.string().trim().min(2).max(60).optional(),
        why: z.string().trim().max(160).optional(),
      }),
    )
    .min(1)
    .max(10),
});

export type ModelNeed = { name: string; search: string; why: string };

function fallbackNeeds(prompt: string, max: number): ModelNeed[] {
  const named = modelSubjectsFromPrompt(prompt);
  if (named.length)
    return named.slice(0, max).map((name) => ({ name, search: name.toLowerCase(), why: 'Named in your request' }));
  const topic = topicFromPrompt(prompt).split(/[,.:;]/)[0]!.trim().slice(0, 60);
  return [{ name: topic, search: topic.toLowerCase(), why: 'The topic of your lesson' }];
}

export function modelPlanRoutes(app: ApiApp, env: ApiEnv) {
  app.post(
    '/learning/lesson-wizard/model-plan',
    { preHandler: app.authenticate, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request_) => {
      const { prompt, audience, max } = request.parse(request_.body);
      const named = modelSubjectsFromPrompt(prompt);
      const fallback = { models: fallbackNeeds(prompt, max), source: 'rules' as const };
      const ai = aiConfig(env, request_.principal!);
      if (!ai) return fallback;
      try {
        const text = await chat(
          ai,
          [
            {
              role: 'system',
              content: [
                'You plan the 3D models for a school, college or university lesson in LessonCloud. Each model gets its own explore section with labelled parts.',
                `Reply with JSON only: {"models":[{"name":"…","search":"…","why":"…"}]} with 1 to ${max} items, in teaching order.`,
                '- name: the object, in two to four words a teacher would use ("Compound microscope", "Human heart").',
                '- search: the words to search a 3D model library for it, plain English, two or three words, no "3D" or "model".',
                '- why: one short sentence on what students learn from it.',
                'Choose real, physical objects or structures that can be modelled in 3D and that students can explore part by part. ' +
                  'Name a thing, never a process: "Cumulus cloud", not "Cloud formation". ' +
                  'Never list abstract ideas, activities, diagrams or people.',
                'The first item is the main subject of the lesson itself. Add another only when the lesson cannot be taught without it.',
                named.length
                  ? `The teacher named these models; keep all of them first, in this order: ${named.join(', ')}. Add others only if there is room and they clearly help.`
                  : 'Pick the fewest models that teach the topic well; prefer one strong model to several weak ones.',
              ].join('\n'),
            },
            { role: 'user', content: `${audience ? `Class: ${audience}\n` : ''}${prompt}` },
          ],
          { json: true, maxTokens: 500, temperature: 0, timeoutMs: 25_000, feature: 'model_plan' },
        );
        const parsed = answer.safeParse(parseJsonAnswer(text));
        if (!parsed.success) return fallback;
        const seen = new Set<string>();
        const models: ModelNeed[] = [];
        // Named models are guaranteed, whatever the answer says.
        for (const name of named) {
          const hit = parsed.data.models.find((m) => m.name.toLowerCase() === name.toLowerCase());
          // The teacher's own words find their model best; Leo's rewording can drift.
          models.push({ name, search: name.toLowerCase(), why: hit?.why ?? 'Named in your request' });
          seen.add(name.toLowerCase());
        }
        for (const m of parsed.data.models) {
          if (seen.has(m.name.toLowerCase())) continue;
          seen.add(m.name.toLowerCase());
          models.push({ name: m.name, search: (m.search ?? m.name).toLowerCase(), why: m.why ?? '' });
        }
        return { models: models.slice(0, max), source: 'ai' as const };
      } catch {
        return fallback;
      }
    },
  );
}
