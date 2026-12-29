import { z } from 'zod';
import { promptIntent } from '@lessoncloud/types';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { aiConfig, chat, parseJsonAnswer } from '../../lib/ai';

/**
 * What a prompt typed on the workspace home asks for. The AI decides when it is set up;
 * otherwise, or if it fails, plain keyword rules decide. Either way the teacher is never stuck.
 */
const intents = ['lesson', 'simulation', 'model', 'find', 'help', 'chat'] as const;
const request = z
  .object({
    prompt: z.string().trim().min(2).max(2000),
    /** What was said just before, so "make a lesson on that" can be understood. */
    history: z
      .array(z.object({ role: z.enum(['teacher', 'leo']), text: z.string().max(1500) }).strict())
      .max(8)
      .default([]),
  })
  .strict();
const answer = z.object({
  intent: z.enum(intents),
  topic: z.string().trim().max(200).optional().nullable(),
  // The model often writes the word "null"; an unusable format must not discard the whole answer.
  format: z.enum(['presentation', 'document']).nullable().catch(null),
  reply: z.string().trim().max(2000).optional().nullable(),
});
const GREETING =
  'Hi! What are you teaching next? You can also just ask me something.';
const AWAY = 'I can’t answer questions right now, but I can still make a lesson on it.';

export function homeIntentRoutes(app: ApiApp, env: ApiEnv) {
  app.post(
    '/learning/home/intent',
    { preHandler: app.authenticate, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request_) => {
      const { prompt, history } = request.parse(request_.body);
      const { intent: guessed, sure } = promptIntent(prompt);
      const fallback = {
        intent: guessed, topic: null, format: null,
        reply: guessed === 'chat' ? (sure ? GREETING : AWAY) : null, source: 'rules' as const,
      };
      const ai = aiConfig(env, request_.principal!);
      if (!ai) return fallback;
      try {
        const text = await chat(
          ai,
          [
            {
              role: 'system',
              content: [
                'You are Leo, the assistant in LessonCloud, an app where teachers build interactive lessons with 3D models. Decide what the last message asks for, and answer it when it is a question.',
                'Reply with JSON only: {"intent":"lesson|simulation|model|find|help|chat","topic":"…","format":"presentation|document|null","reply":"…"}.',
                '- lesson: they ask for a lesson, class, lecture, presentation, slides, worksheet or quiz to be made, or only name a topic to teach ("Photosynthesis", "Volcanoes for class 8").',
                '- simulation: they ask you to build or show an interactive simulation, animation or virtual experiment of something ("simulate a pendulum"), without asking for a lesson.',
                '- model: they want to work on a 3D model itself: label, annotate or prepare a model, without asking for a lesson.',
                '- find: they want to find or open lessons they already made.',
                '- help: they ask how to use the app.',
                '- chat: anything else: a greeting, a question about any subject ("What is photosynthesis?"), advice, ideas, or small talk. Asking about a topic is not asking for a lesson.',
                'reply: only for chat. Answer the question itself, correctly and directly, in their language: usually one to four plain sentences, more only if they ask for a list or detail. No markdown. Never say you made or saved anything. Otherwise null.',
                'topic: the teachable subject in two to five words, taken from the earlier messages when they say "that" or "it", or null when there is none. format: only if they clearly say slides/presentation or document/handout/worksheet.',
              ].join('\n'),
            },
            ...history.map((h) => ({
              role: h.role === 'teacher' ? ('user' as const) : ('assistant' as const),
              content: h.text,
            })),
            { role: 'user', content: prompt },
          ],
          { json: true, maxTokens: 700, temperature: 0.2, timeoutMs: 12_000, feature: 'home_intent' },
        );
        const parsed = answer.safeParse(parseJsonAnswer(text));
        if (!parsed.success) return fallback;
        const { intent, topic, format, reply } = parsed.data;
        return {
          intent, topic: topic && topic.toLowerCase() !== 'null' ? topic : null, format: format ?? null,
          reply: intent === 'chat' ? reply || GREETING : null,
          source: 'ai' as const,
        };
      } catch {
        return fallback;
      }
    },
  );
}
