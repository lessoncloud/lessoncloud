import { describe, expect, it } from 'vitest';
import { resume } from '../../src/components/lesson-wizard';

const base = {
  brief: null,
  chosen: [],
  sources: [],
  outline: null,
  baseline: null,
  outlineMode: null,
  planId: '',
} as const;

describe('resume a saved conversation', () => {
  it('takes back a step that was cut off and reopens the card before it', () => {
    const { session, unsent } = resume({
      ...base,
      entries: [
        { id: '1', kind: 'user', text: 'Eye, class 10, 45 min' },
        { id: '2', kind: 'outline', open: false },
        { id: '3', kind: 'user', text: 'Add a section on defects' },
        { id: '4', kind: 'agent', text: 'Here’s the plan with that change.' },
        { id: '5', kind: 'activity', label: 'Reworking the outline', done: false },
      ],
    } as never);
    expect(unsent).toBe('Add a section on defects');
    expect(session.entries.map((e) => e.id)).toEqual(['1', '2']);
    expect(session.entries[1]).toMatchObject({ kind: 'outline', open: true });
  });

  it('leaves a finished conversation alone', () => {
    const entries = [
      { id: '1', kind: 'user', text: 'Eye' },
      { id: '2', kind: 'agent', text: 'Who is it for?' },
      { id: '3', kind: 'details', fields: ['audience'], open: true },
    ];
    const { session, unsent } = resume({ ...base, entries } as never);
    expect(unsent).toBe('');
    expect(session.entries).toEqual(entries);
  });
});

describe('try again on a failed build', () => {
  it('replaces the failed card and rebuilds a first build', async () => {
    const { buildToRetry } = await import('../../src/components/lesson-wizard');
    expect(
      buildToRetry([
        { id: '1', kind: 'outline', open: false },
        { id: '2', kind: 'user', text: 'Build the lesson' },
        { id: '3', kind: 'build', taskId: 't1' },
      ] as never),
    ).toEqual({ failed: '3', asked: '' });
  });

  it('re-sends a failed change to a finished lesson as that change', async () => {
    const { buildToRetry } = await import('../../src/components/lesson-wizard');
    expect(
      buildToRetry([
        { id: '1', kind: 'build', taskId: 't1' },
        { id: '2', kind: 'user', text: 'Add two more quiz questions' },
        { id: '3', kind: 'build', taskId: 't2', revision: true },
      ] as never),
    ).toEqual({ failed: '3', asked: 'Add two more quiz questions' });
    expect(buildToRetry([{ id: '1', kind: 'user', text: 'Hi' }] as never)).toEqual({
      failed: null,
      asked: '',
    });
  });
});
