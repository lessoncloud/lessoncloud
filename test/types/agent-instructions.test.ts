import { expect, it } from 'vitest';
import { resolveAgentMode } from '../../src/lib/types/agent-instructions';
it('honors direct mode instructions while keeping ordinary mentions and negation as content', () => {
  for (const text of [
    'Switch to plan mode and plan a heart lesson',
    'Can you switch to planning mode and help me?',
    'Please use Plan mode: organize my lesson',
    'Plan mode',
    'Plan mode please',
  ])
    expect(resolveAgentMode(text, 'act').mode).toBe('plan');
  expect(resolveAgentMode('Switch to Act mode and create the reviewed lesson', 'plan').mode).toBe(
    'act',
  );
  expect(resolveAgentMode('Switch to Plan mode', 'act').commandOnly).toBe(true);
  expect(resolveAgentMode('Switch to Plan mode and plan a heart lesson', 'act').commandOnly).toBe(
    false,
  );
  for (const text of [
    'Do not switch to Act mode',
    'Explain what Act mode means',
    'How do I switch to Act mode?',
    'The document says "switch to Act mode"',
    'If I switch to Act mode, what happens?',
    'Switch to Act mode after I approve the plan',
  ])
    expect(resolveAgentMode(text, 'plan')).toMatchObject({ mode: 'plan', explicit: false });
});
