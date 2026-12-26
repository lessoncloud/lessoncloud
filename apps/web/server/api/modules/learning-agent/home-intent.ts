import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { aiConfig, chat, parseJsonAnswer } from '../../lib/ai';

/**
 * What a prompt typed on the workspace home asks for. The AI decides when it is set up;
 * otherwise, or if it fails, plain keyword rules decide. Either way the teacher is never stuck.
 */
const intents = ['lesson', 'model', 'find', 'help'] as const;
type Intent = (typeof intents)[number];
const request = z.object({ prompt: z.string().trim().min(2).max(2000) }).strict();
const answer = z.object({
  intent: z.enum(intents),
  topic: z.string().trim().max(200).optional().nullable(),
  format: z.enum(['presentation', 'document']).optional().nullable(),
});

export function guessIntent(prompt: string): Intent {
  const text = prompt.toLowerCase();
  if (/\b(how do i|how to use|help me use|where is|what is lessoncloud)\b/.test(text)) return 'help';
  if (/\b(find|search|show|open)\b.*\b(my|saved|old|existing)\b.*\b(lesson|lessons|material)s?\b/.test(text))
    return 'find';
  if (
    /\b(3d|three[- ]d|model|glb|annotat|label|hotspot|sketchfab)\w*/.test(text) &&
    !/\b(lesson|teach|class|lecture|presentation|slides|worksheet|quiz)\b/.test(text)
  )
    return 'model';
  return 'lesson';
}

export function homeIntentRoutes(app: ApiApp, env: ApiEnv) {
  app.post(
    '/learning/home/intent',
    { preHandler: app.authenticate, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request_) => {
      const { prompt } = request.parse(request_.body);
      const fallback = { intent: guessIntent(prompt), topic: null, format: null, source: 'rules' as const };
      const ai = aiConfig(env, request_.principal!);
      if (!ai) return fallback;
      try {
        const text = await chat(
          ai,
          [
            {
              role: 'system',
              content: [
                'You route a message typed on the home screen of LessonCloud, an app where teachers build interactive lessons with 3D models.',
                'Reply with JSON only: {"intent":"lesson|model|find|help","topic":"…","format":"presentation|document|null"}.',
                '- lesson: they want a lesson, class, lecture, presentation, slides, worksheet or quiz made, or just name a topic to teach (default when unsure).',
                '- model: they want to work on a 3D model itself: label, annotate or prepare a model, without asking for a lesson.',
                '- find: they want to find or open lessons they already made.',
                '- help: they ask how to use the app.',
                'topic: the subject in a few words, or null. format: only if they clearly say slides/presentation or document/handout/worksheet.',
              ].join('\n'),
            },
            { role: 'user', content: prompt },
          ],
          { json: true, maxTokens: 120, temperature: 0, timeoutMs: 12_000, feature: 'home_intent' },
        );
        const parsed = answer.safeParse(parseJsonAnswer(text));
        return parsed.success
          ? { intent: parsed.data.intent, topic: parsed.data.topic ?? null, format: parsed.data.format ?? null, source: 'ai' as const }
          : fallback;
      } catch {
        return fallback;
      }
    },
  );
}
