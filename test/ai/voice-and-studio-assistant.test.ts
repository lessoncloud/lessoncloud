import { describe, expect, it, vi } from 'vitest';

import { humanizeReply } from '../../src/lib/ai/voice';
import {
  checkStudioActions,
  runStudioAssistant,
} from '../../src/server/api/modules/learning-agent/studio-assistant';
import type { ApiEnv } from '../../src/server/api/env';
import type { StudioAssistantRequest } from '../../src/lib/types';

describe('humanizeReply', () => {
  it('drops stock openers and closers but keeps the content', () => {
    expect(
      humanizeReply(
        'Great question! Mitochondria release energy from food.\n\nI hope this helps! Let me know if you have any other questions.',
      ),
    ).toBe('Mitochondria release energy from food.');
    expect(humanizeReply("Certainly! here's how it works.")).toBe("Here's how it works.");
  });
  it('leaves ordinary replies and genuine follow-up questions alone', () => {
    const plain = 'The left ventricle pumps blood to the body. Want a labelled diagram next?';
    expect(humanizeReply(plain)).toBe(plain);
  });
  it('never returns an empty reply', () => {
    expect(humanizeReply('Great question!')).toBe('Great question!');
  });
});

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const studio: StudioAssistantRequest['studio'] = {
  title: 'Animal cell',
  description: null,
  language: 'en',
  languages: ['en'],
  annotations: [
    { id: A, order: 0, title: 'Nucleus', body: 'Holds DNA.', part: 'Cell/Nucleus' },
    { id: B, order: 1, title: 'Membrane', body: '', part: 'Cell/Membrane' },
  ],
  parts: [
    { path: 'Cell/Nucleus', name: 'Nucleus', size: 0.1, where: 'centre' },
    { path: 'Cell/Membrane', name: 'Membrane', size: 0.9, where: 'centre' },
    { path: 'Cell/Mito_01', name: 'Mito_01', size: 0.02, where: 'top left' },
  ],
  animations: [],
  quizQuestions: 0,
};

describe('studio assistant references', () => {
  it('accepts proposals that cite only what the editor sent', () => {
    expect(() =>
      checkStudioActions(
        [
          { type: 'add_label', part: 'Cell/Mito_01', title: 'Mitochondrion', body: 'Makes ATP.' },
          { type: 'edit_label', id: B, body: 'Controls what enters the cell.' },
          { type: 'build_quiz', ids: [A, B] },
        ],
        studio,
      ),
    ).not.toThrow();
  });
  it('rejects invented parts and label ids', () => {
    expect(() =>
      checkStudioActions(
        [{ type: 'add_label', part: 'Cell/Golgi', title: 'Golgi', body: 'x' }],
        studio,
      ),
    ).toThrow(/Unknown part/);
    expect(() =>
      checkStudioActions(
        [{ type: 'remove_label', id: '33333333-3333-4333-8333-333333333333' }],
        studio,
      ),
    ).toThrow(/Unknown label/);
  });
});

describe('runStudioAssistant', () => {
  const env = {
    AI_TEXT_BASE_URL: 'https://qwen.example/api/generate',
    AI_TEXT_MODEL: 'qwen',
  } as unknown as ApiEnv;
  const reply = (body: unknown) =>
    Response.json({ response: JSON.stringify(body), done: true, model: 'served-qwen' });

  it('returns validated proposals with a cleaned-up reply', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(
      reply({
        scope: 'studio',
        reply: 'Great question! I found one unlabelled organelle worth adding.',
        actions: [
          {
            type: 'add_label',
            part: 'Cell/Mito_01',
            title: 'Mitochondrion',
            body: 'Releases energy.',
          },
        ],
      }),
    );
    const result = await runStudioAssistant(
      env,
      { message: 'label the rest', history: [], studio },
      f,
    );
    expect(result.mode).toBe('ai');
    expect(result.reply).toBe('I found one unlabelled organelle worth adding.');
    expect(result.actions).toHaveLength(1);
  });

  it('never passes through a proposal that cites an unknown part', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(
      reply({
        scope: 'studio',
        reply: 'Adding the Golgi.',
        actions: [
          { type: 'add_label', part: 'Cell/Golgi', title: 'Golgi', body: 'Packs proteins.' },
        ],
      }),
    );
    const result = await runStudioAssistant(env, { message: 'add golgi', history: [], studio }, f);
    expect(result.actions).toHaveLength(0);
    expect(result.mode).toBe('unavailable');
  });

  it('explains when no provider is configured', async () => {
    const result = await runStudioAssistant({} as ApiEnv, { message: 'hi', history: [], studio });
    expect(result.mode).toBe('unavailable');
    expect(result.actions).toEqual([]);
  });
});
