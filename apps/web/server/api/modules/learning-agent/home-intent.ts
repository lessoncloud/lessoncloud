import { chatReference } from '../../lib/source-text';
import { requirePrivateAuthor } from '../learning-hub/access';
import { z } from 'zod';
import { promptIntent } from '@lessoncloud/types';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { aiConfig, chat, parseJsonAnswer } from '../../lib/ai';
import { prompt as promptOf } from '@lessoncloud/db/ai-prompt-store';

/**
 * What a prompt typed on the workspace home asks for. The AI decides when it is set up;
 * otherwise, or if it fails, plain keyword rules decide. Either way the teacher is never stuck.
 */
const intents = ['lesson', 'simulation', 'model', 'find', 'help', 'chat'] as const;
const request = z
  .object({
    sourceIds: z.array(z.string().uuid()).max(20).optional(),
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
      const { prompt, history, sourceIds } = request.parse(request_.body);
      if (sourceIds?.length) requirePrivateAuthor(request_.principal!);
      const { reference, audience } = await chatReference(request_.principal!, sourceIds, prompt);
      const { intent: guessed, sure } = promptIntent(prompt);
      const fallback = reference ? {
        intent: 'chat', topic: null, format: null, source: 'rules' as const,
        reply: 'I couldn’t answer from your attachments. Please try again.',
      } : {
        intent: guessed, topic: null, format: null,
        reply: guessed === 'chat' ? (sure ? GREETING : AWAY) : null, source: 'rules' as const,
      };
      const ai = aiConfig(env, request_.principal!);
      if (!ai) return fallback;
      try {
        const system = await promptOf('home.intent');
        const text = await chat(
          ai,
          [
            { role: 'system', content: system.text },
            ...history.map((h) => ({
              role: h.role === 'teacher' ? ('user' as const) : ('assistant' as const),
              content: h.text,
            })),
            ...(reference ? [{ role: 'user' as const, content: reference }] : []),
            { role: 'user', content: prompt },
          ],
          { json: true, maxTokens: 700, temperature: 0.2, timeoutMs: reference ? 25_000 : 12_000, feature: 'home_intent', prompts: [system] },
        );
        const parsed = answer.safeParse(parseJsonAnswer(text));
        if (!parsed.success || (reference && parsed.data.intent === 'chat' && !parsed.data.reply)) return fallback;
        const { intent, topic, format, reply } = parsed.data;
        return {
          audience,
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
