import { z } from 'zod';
import { LESSON_LANGUAGES } from '@lessoncloud/types';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { requirePrivateAuthor } from '../learning-hub/access';
import { AiError, aiConfig, chat, parseJsonAnswer, requireAi } from '../../lib/ai';
import { ConflictError } from '../../lib/errors';
import { LABEL_FOCUSES, readSuggestion, suggestMessages, suggestRequest } from './studio-suggest';

const language = z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/);
const MOST_LABELS = 12;
const labelRequest = z
  .object({
    title: z.string().trim().min(1).max(300),
    topic: z.string().trim().max(500).optional(),
    audience: z.string().trim().max(200).optional(),
    /** What the labels are about: the model's parts, how it works, or where it matters. */
    focus: z.enum(LABEL_FOCUSES).optional(),
    language: language.default('en'),
    /** Left out when Leo should decide how many the model needs. */
    count: z.number().int().min(1).max(MOST_LABELS).optional(),
    /** Names of the model's parts, read in the browser, so labels can sit on real parts. */
    parts: z.array(z.string().trim().min(1).max(200)).max(150).default([]),
    /** Labels already on the model, so the AI does not repeat them. */
    existing: z.array(z.string().trim().max(200)).max(100).default([]),
  })
  .strict();

const labelAnswer = z.object({
  labels: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        title: z.string().trim().min(1).max(200),
        body: z.string().trim().min(1).max(1200),
        ask: z.string().trim().max(400).optional().nullable(),
        part: z.union([z.number().int(), z.string().trim().max(200)]).optional().nullable(),
      }),
    )
    .min(1),
});

/** English name for a language code: one of the lesson languages, else the browser's name for it. */
function languageName(code: string) {
  const known = LESSON_LANGUAGES.find((lang) => lang.code === code);
  if (known) return known.label;
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Part names worth showing the AI: skip generic exporter names like "Object_12" or "mesh_0". */
function meaningfulParts(parts: string[]) {
  const generic = /^(object|mesh|node|group|primitive|geometry|sketchfab|root|scene|gltf|defaultmaterial|material|polysurface|cube|sphere|cylinder|plane)[\s_.-]*\d*$/i;
  return [...new Set(parts.map((part) => part.trim()))].filter(
    (part) => part.length > 1 && !generic.test(part) && !/^[\d\s_.-]+$/.test(part),
  );
}

const FOCUS_BRIEF = {
  parts: 'Focus: name the main parts and what each one is.',
  process: 'Focus: how it works. Let the labels follow the process in order, each at the place where that step happens.',
  real_life: 'Focus: real life. Tie each label to health, industry, nature, history or everyday use.',
};

export function studioAiRoutes(app: ApiApp, env: ApiEnv) {
  // Leo looks at the model first and suggests what its labels could teach, and to whom.
  app.post(
    '/learning/studio/labels/suggest',
    { preHandler: app.authenticate, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request) => {
      requirePrivateAuthor(request.principal!);
      const ai = requireAi(aiConfig(env, request.principal!));
      const input = suggestRequest.parse(request.body);
      const messages = suggestMessages(input, meaningfulParts(input.parts), languageName(input.language));
      try {
        const text = await chat(ai, messages, {
          json: true,
          maxTokens: 700,
          temperature: 0.4,
          timeoutMs: 60_000,
          feature: 'studio_marker_ideas',
        });
        const suggestion = readSuggestion(parseJsonAnswer(text), input.most);
        if (suggestion) return suggestion;
      } catch (error) {
        if (!(error instanceof AiError)) throw error;
        throw new ConflictError(
          error.status === 503 ? error.message : 'Leo couldn’t look at the model just now.',
          'AI_UNAVAILABLE',
        );
      }
      throw new ConflictError('Leo couldn’t make sense of this model.', 'AI_BAD_ANSWER');
    },
  );
  app.post(
    '/learning/studio/labels',
    { preHandler: app.authenticate, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request) => {
      requirePrivateAuthor(request.principal!);
      const ai = requireAi(aiConfig(env, request.principal!));
      const input = labelRequest.parse(request.body);
      const parts = meaningfulParts(input.parts);
      const lang = languageName(input.language);
      const system = [
        'You write teaching labels (hotspots) for a 3D model used in a school, college or university lesson.',
        'Match the depth and vocabulary to the audience: everyday words for young pupils, discipline terms for college and university students.',
        'Each label points at one real feature of the model a learner should notice.',
        'Reply with JSON only: {"labels":[{"label":"…","title":"…","body":"…","ask":"…","part":1}]}.',
        '- label: 1-4 words, the name shown on the pin.',
        '- title: a short heading for the explanation.',
        '- body: 2-3 clear, factually correct sentences for the audience. No markdown.',
        '- ask: one open question a teacher can ask the class at this point.',
        parts.length
          ? '- part: the NUMBER of the part in the numbered parts list that this label belongs on, or null if none fits.'
          : '- part: null.',
        `Write label, title, body and ask in ${lang}.`,
        'Do not repeat labels that already exist.',
      ].join('\n');
      const user = [
        `Model: ${input.title}`,
        input.topic ? `Lesson topic: ${input.topic}` : null,
        input.focus ? FOCUS_BRIEF[input.focus] : null,
        `Audience: ${input.audience || 'students'}`,
        input.count
          ? `Number of labels: ${input.count}`
          : `Number of labels: you decide, from 2 to ${MOST_LABELS}. One for each feature worth pointing out; a simple or single-piece model needs few.`,
        parts.length
          ? `Parts of the model:\n${parts
              .slice(0, 120)
              .map((part, index) => `${index + 1}. ${part}`)
              .join('\n')}`
          : null,
        input.existing.length ? `Labels already on the model: ${input.existing.join(', ')}` : null,
      ]
        .filter(Boolean)
        .join('\n');
      let answer: z.infer<typeof labelAnswer> | null = null;
      for (let attempt = 0; attempt < 2 && !answer; attempt += 1) {
        try {
          const text = await chat(
            ai,
            [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
            { json: true, maxTokens: (input.count ?? MOST_LABELS) > 8 ? 3600 : 2400, temperature: attempt ? 0.2 : 0.5, timeoutMs: 80_000, feature: 'studio_markers' },
          );
          const parsed = labelAnswer.safeParse(parseJsonAnswer(text));
          if (parsed.success) answer = parsed.data;
        } catch (error) {
          if (error instanceof AiError)
            throw new ConflictError(
              error.status === 503
                ? error.message
                : error.retryable
                  ? 'The AI is busy right now. Try again in a minute.'
                  : 'The AI could not write labels for this model.',
              'AI_UNAVAILABLE',
            );
          throw error;
        }
      }
      if (!answer) throw new ConflictError('The AI gave an unusable answer. Try again.', 'AI_BAD_ANSWER');
      const known = new Map(parts.map((part) => [part.toLowerCase(), part]));
      // The AI is asked for the part's number; accept "3", "3. name" or the name itself too.
      const resolvePart = (value: number | string | null | undefined) => {
        if (value == null || value === '') return null;
        const text = String(value).trim();
        const number = /^(\d+)(?:\.|\)|$)/.exec(text)?.[1];
        if (number) return parts[Number(number) - 1] ?? null;
        return known.get(text.toLowerCase()) ?? null;
      };
      // Backup when the AI gives no part: a label word that matches a word in a part's name.
      const words = (text: string) => text.toLowerCase().split(/[^\p{L}]+/u).filter((word) => word.length >= 3);
      const partWords = parts.map((part) => ({ part, words: words(part) }));
      const byName = (label: string) => {
        const wanted = words(label);
        return (
          partWords.find((entry) =>
            entry.words.some((word) => wanted.some((w) => word.startsWith(w) || w.startsWith(word))),
          )?.part ?? null
        );
      };
      const taken = new Set(input.existing.map((item) => item.toLowerCase()));
      const labels = answer.labels
        .filter((item) => !taken.has(item.label.toLowerCase()))
        .slice(0, input.count ?? MOST_LABELS)
        .map((item) => ({
          label: item.label,
          title: item.title,
          body: item.body,
          ask: item.ask || null,
          part: resolvePart(item.part) ?? byName(item.label),
        }));
      return { labels };
    },
  );
}
