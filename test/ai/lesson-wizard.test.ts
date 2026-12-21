import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

import {
  confirmedOutlineSchema,
  detectFormat,
  fallbackOutline,
  mergeBrief,
  nextLessonStep,
  ruleIntent,
  topicFromPrompt,
  type LessonBrief,
  outlineProblems,
  outlineTimes,
  parseLessonPrompt,
  splitMinutes,
  type ConfirmedOutline,
} from '@/lib/types';
import type { ApiEnv } from '../../src/server/api/env';
import {
  draftLessonOutline,
  lessonTurn,
} from '../../src/server/api/modules/learning-agent/lesson-wizard';
import { modelSearchTerms } from '../../src/components/lesson-wizard';
import { composeLessonDraft } from '../../src/server/jobs/learning/lesson-composition';

const heart = `private:${randomUUID()}`;
const vessels = `private:${randomUUID()}`;
const request = {
  prompt: 'Teach the human heart and how blood flows through it',
  format: 'presentation' as const,
  audience: 'Class 8',
  minutes: 40,
  language: 'en' as const,
  models: [
    { reference: heart, title: 'Human heart' },
    { reference: vessels, title: 'Circulatory system' },
  ],
};

describe('reading the prompt', () => {
  it('finds class, year, length and language when the prompt names them', () => {
    expect(parseLessonPrompt('Photosynthesis for class 7')).toEqual({ audience: 'Class 7' });
    expect(parseLessonPrompt('Gear trains for 2nd year mechanical engineering')).toEqual({
      audience: '2nd year mechanical engineering',
    });
    expect(parseLessonPrompt('Fractions, class 6-8, 45 minutes, in Hindi')).toEqual({
      audience: 'Class 6–8',
      minutes: 45,
      language: 'hi',
    });
    expect(parseLessonPrompt('Rivers of Odisha in Odia for an hour')).toEqual({
      minutes: 60,
      language: 'or',
    });
  });

  it('asks who it is for when the prompt does not say', () => {
    expect(parseLessonPrompt('Teach the human heart and how blood flows through it')).toEqual({});
  });

  it('searches models by the topic, not the class or verbs', () => {
    expect(modelSearchTerms('Teach the human heart and how blood flows through it')).toBe(
      'human heart blood',
    );
    expect(modelSearchTerms('Gear trains for 2nd year mechanical engineering')).toBe('gear trains');
  });
});

describe('timed outline rules', () => {
  it('splits a class into whole minutes that add up exactly', () => {
    for (const total of [30, 40, 45, 60, 13])
      expect(splitMinutes(total, [5, 10, 10, 10, 5]).reduce((a, b) => a + b, 0)).toBe(total);
    expect(splitMinutes(40, [5, 10, 10, 10, 5])).toEqual([5, 10, 10, 10, 5]);
  });

  it('the fallback outline follows every rule', () => {
    for (const minutes of [30, 40, 45, 60])
      for (const models of [request.models.slice(0, 1), request.models]) {
        const outline = fallbackOutline({ ...request, minutes, models });
        expect(
          outlineProblems(
            outline,
            minutes,
            models.map((m) => m.reference),
          ),
        ).toEqual([]);
      }
    const outline = fallbackOutline(request);
    expect(outline.sections.map((s) => s.role)).toEqual([
      'hook',
      'explore',
      'explore',
      'flipped',
      'check',
    ]);
    expect(outlineTimes(outline.sections)).toEqual([
      [0, 5],
      [5, 15],
      [15, 25],
      [25, 35],
      [35, 40],
    ]);
  });

  it('warns when the plan runs over and when a rule is broken', () => {
    const outline = fallbackOutline(request);
    outline.sections[1]!.minutes += 3;
    expect(outlineProblems(outline, 40, [heart, vessels])[0]).toMatch(/3 min over/);
    const noExplore = {
      sections: outline.sections.filter((s) => s.role !== 'explore'),
    };
    expect(outlineProblems(noExplore, 20, [heart])).toContain(
      'Include at least one 3D explore section.',
    );
    expect(outlineProblems(outline, 43, [heart])).toEqual([
      '“Explore: Circulatory system” uses a model that was not chosen.',
    ]);
  });
});

describe('drafting the outline', () => {
  const env = {
    AI_TEXT_PROVIDER: 'ollama',
    AI_TEXT_BASE_URL: 'https://qwen.example/api/generate',
    AI_TEXT_MODEL: 'qwen',
  } as unknown as ApiEnv;
  const reply = (body: unknown) =>
    Response.json({ response: JSON.stringify(body), done: true, model: 'served-qwen' });

  it('fits the AI outline to the class length', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(
      reply({
        title: 'The human heart',
        sections: [
          {
            role: 'hook',
            title: 'Your heart beats 1,00,000 times a day',
            summary: 'One fact, one question.',
            minutes: 4,
            modelReference: null,
          },
          {
            role: 'explore',
            title: 'Inside the heart: four chambers and the big vessels',
            summary: 'Open each hotspot.',
            minutes: 8,
            modelReference: heart,
          },
          {
            role: 'explore',
            title: 'Follow one drop of blood',
            summary: 'Trace the path.',
            minutes: 8,
            modelReference: vessels,
          },
          {
            role: 'flipped',
            title: 'Teach it back',
            summary: 'Pairs explain.',
            minutes: 8,
            modelReference: null,
          },
          {
            role: 'check',
            title: 'Exit ticket: quick check',
            summary: 'Three questions.',
            minutes: 4,
            modelReference: null,
          },
        ],
      }),
    );
    const result = await draftLessonOutline(env, request, f);
    expect(result.mode).toBe('ai');
    expect(result.outline.sections.map((s) => s.minutes)).toEqual([5, 10, 10, 10, 5]);
  });

  it('falls back to a sound template when the AI breaks the rules', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(
      reply({
        title: 'The human heart',
        sections: [
          {
            role: 'explore',
            title: 'Inside the heart',
            summary: 'Hotspots.',
            minutes: 20,
            modelReference: 'private:00000000-0000-0000-0000-000000000000',
          },
          {
            role: 'explore',
            title: 'More of the heart',
            summary: 'Hotspots.',
            minutes: 10,
            modelReference: heart,
          },
          {
            role: 'flipped',
            title: 'Teach it back',
            summary: 'Pairs explain.',
            minutes: 10,
            modelReference: null,
          },
        ],
      }),
    );
    const result = await draftLessonOutline(env, request, f);
    expect(result.mode).toBe('template');
    expect(outlineProblems(result.outline, 40, [heart, vessels])).toEqual([]);
  });

  it('works without an AI service', async () => {
    const result = await draftLessonOutline({} as ApiEnv, request);
    expect(result.mode).toBe('template');
  });
});

describe('the conversation', () => {
  const brief: LessonBrief = {
    topic: 'Gear trains',
    audience: '2nd year mechanical',
    minutes: 45,
    language: null,
    format: null,
  };

  it('keeps the topic and drops the class, length, language and format', () => {
    expect(topicFromPrompt('Teach the human heart and how blood flows through it')).toBe(
      'The human heart and how blood flows through it',
    );
    expect(topicFromPrompt('Photosynthesis for class 7, 40 minutes, in Hindi')).toBe(
      'Photosynthesis',
    );
    expect(topicFromPrompt('Create a 30 min lesson on fractions as slides')).toBe('Fractions');
  });

  it('reads the format from plain words', () => {
    expect(detectFormat('make it a handout')).toBe('document');
    expect(detectFormat('slides please')).toBe('presentation');
    expect(detectFormat('the water cycle')).toBeUndefined();
  });

  it('merges only what was said', () => {
    expect(mergeBrief(brief, 'make it 40 minutes in Hindi')).toEqual({
      ...brief,
      minutes: 40,
      language: 'hi',
    });
  });

  it('asks for the class and length only when they are missing', () => {
    const open = { ...brief, audience: null, minutes: null };
    expect(nextLessonStep('start', undefined, open, 'details')).toEqual({
      action: 'ask',
      ask: ['audience', 'minutes', 'language', 'format'],
    });
    expect(nextLessonStep('start', undefined, brief, 'details').action).toBe('find_models');
  });

  it('re-plans when the outline is open and something changes, and builds on approval', () => {
    expect(nextLessonStep('outline', brief, brief, 'build').action).toBe('build');
    expect(nextLessonStep('outline', brief, { ...brief, minutes: 40 }, 'build').action).toBe(
      'revise_outline',
    );
    expect(nextLessonStep('outline', brief, brief, 'revise').action).toBe('revise_outline');
    expect(nextLessonStep('outline', brief, brief, 'question').action).toBe('reply');
    expect(nextLessonStep('models', brief, brief, 'search').action).toBe('find_models');
  });

  it('reads intent from plain words without AI', () => {
    expect(ruleIntent('Looks good', 'outline')).toBe('build');
    expect(ruleIntent('add a 5-minute recap', 'outline')).toBe('revise');
    expect(ruleIntent('show me a different model', 'models')).toBe('search');
    expect(ruleIntent('why start with a hook?', 'outline')).toBe('question');
  });

  it('answers by rules without an AI service', async () => {
    const turn = await lessonTurn({} as ApiEnv, {
      message: 'Teach the human heart and how blood flows through it',
      stage: 'start',
    });
    expect(turn.mode).toBe('rules');
    expect(turn.action).toBe('ask');
    expect(turn.brief.topic).toBe('The human heart and how blood flows through it');
    expect(turn.reply).toBe(
      'A lesson on the human heart and how blood flows through it. Who is it for?',
    );
  });

  it('does not let the AI invent a class or a length the teacher never gave', async () => {
    const env = {
      AI_TEXT_PROVIDER: 'ollama',
      AI_TEXT_BASE_URL: 'https://qwen.example/api/generate',
      AI_TEXT_MODEL: 'qwen',
    } as unknown as ApiEnv;
    const f = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        response: JSON.stringify({
          topic: 'The human heart',
          audience: 'Class 9',
          minutes: 40,
          language: null,
          format: null,
          intent: 'question',
          searchTerms: 'human heart',
          reply: 'A lesson on the human heart.',
        }),
        done: true,
        model: 'served-qwen',
      }),
    );
    const turn = await lessonTurn(
      env,
      { message: 'How does blood flow through the heart?', stage: 'start' },
      f,
    );
    expect(turn.mode).toBe('ai');
    expect(turn.brief.audience).toBeNull();
    expect(turn.brief.minutes).toBeNull();
    expect(turn.action).toBe('ask');
    expect(turn.searchTerms).toBe('human heart');
  });
});

describe('composing a lesson from a confirmed outline', () => {
  const outline: ConfirmedOutline = confirmedOutlineSchema.parse({
    ...fallbackOutline({ ...request, models: request.models.slice(0, 1) }),
    format: 'presentation',
    language: 'en',
    models: request.models.slice(0, 1),
  });
  const kinds = ['introduction', 'exploration', 'practice', 'quiz'];
  const draft = (order = kinds) => ({
    title: 'The human heart',
    summary: 'How the heart pumps blood around the body.',
    audience: 'Class 8',
    durationMinutes: 40,
    objectives: ['Name the four chambers of the heart'],
    sections: order.map((kind, i) => ({
      id: `s${i}`,
      kind,
      title: `Draft title ${i}`,
      minutes: 7,
      body: 'The heart has four chambers. Blood enters the atria and leaves from the ventricles.',
      notes: 'Pause here.',
      sourceRefs: [],
      ...(kind === 'quiz'
        ? {
            quiz: {
              prompt: 'How many chambers does the heart have?',
              choices: [
                { id: 'four', label: 'Four' },
                { id: 'two', label: 'Two' },
              ],
              correctIds: ['four'],
              explanation: 'Two atria and two ventricles.',
            },
          }
        : {}),
    })),
  });

  it('keeps the teacher’s sections, titles, minutes and roles, and ends on the check', () => {
    const plan = composeLessonDraft(draft(), { sourceIds: [], durationMinutes: 40, outline });
    expect(plan.sections.map((s) => s.role)).toEqual(['hook', 'explore', 'flipped', 'check']);
    expect(plan.sections.map((s) => s.title)).toEqual(outline.sections.map((s) => s.title));
    expect(plan.sections.map((s) => s.minutes)).toEqual(outline.sections.map((s) => s.minutes));
    expect(plan.format).toBe('presentation');
    expect(plan.sections.at(-1)!.kind).toBe('quiz');
  });

  it('sends a draft that drifts from the outline back for repair', () => {
    expect(() =>
      composeLessonDraft(draft(['introduction', 'explanation', 'quiz', 'recap']), {
        sourceIds: [],
        durationMinutes: 40,
        outline,
      }),
    ).toThrow(/Follow the confirmed outline exactly/);
  });
});

describe('model search terms', () => {
  it('keeps the subject words and drops verbs and filler', async () => {
    const { searchTermsFor } =
      await import('../../src/server/api/modules/learning-agent/lesson-wizard');
    expect(searchTermsFor('How the human eye forms an image')).toBe('human eye');
    expect(searchTermsFor('How blood flows through the heart')).toBe('blood heart');
    expect(searchTermsFor('Gear trains for 2nd year mechanical, 45 min')).toBe('gear trains');
    expect(searchTermsFor('Photosynthesis')).toBe('photosynthesis');
  });
});

describe('a busy AI slot', () => {
  it('answers the turn with the rules instead of failing', async () => {
    const env = {
      AI_TEXT_PROVIDER: 'ollama',
      AI_TEXT_BASE_URL: 'https://qwen.example/api/generate',
      AI_TEXT_MODEL: 'qwen',
    } as unknown as ApiEnv;
    const pause = Object.assign(new Error('queued'), { name: 'HarnessPause' });
    const f = vi.fn<typeof fetch>().mockRejectedValue(pause);
    const turn = await lessonTurn(
      env,
      { message: 'The human eye for class 10, 45 minutes', stage: 'start' },
      f,
    );
    expect(turn.mode).toBe('rules');
    expect(turn.action).toBe('find_models');
    expect(turn.brief).toMatchObject({ audience: 'Class 10', minutes: 45 });
  });

  it('still honours a refusal from the gate', async () => {
    const env = {
      AI_TEXT_PROVIDER: 'ollama',
      AI_TEXT_BASE_URL: 'https://qwen.example/api/generate',
      AI_TEXT_MODEL: 'qwen',
    } as unknown as ApiEnv;
    const refused = Object.assign(new Error('budget'), { name: 'HarnessConflict' });
    const f = vi.fn<typeof fetch>().mockRejectedValue(refused);
    await expect(
      lessonTurn(env, { message: 'The human eye for class 10', stage: 'start' }, f),
    ).rejects.toThrow('budget');
  });
});
