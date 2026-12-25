import assert from 'node:assert/strict';
import test from 'node:test';
import { flows, suggestFlow } from './presentation-flow';
import { fallbackOutline, confirmedOutlineSchema } from './lesson-wizard';
test('all flows generate editable outlines and survive confirmation after reordering', () => {
  for (const kind of Object.keys(flows) as (keyof typeof flows)[]) {
    const input = {
      prompt: 'Solar system',
      models: [{ reference: 'sketchfab:' + 'a'.repeat(32), title: 'Earth' }],
      minutes: 30,
      format: 'presentation' as const,
      language: 'en' as const,
      audience: 'Class 7',
      flow: { kind, subject: 'Science', objective: 'Explain orbits', band: '6–8' as const },
    };
    const outline = fallbackOutline(input);
    assert.equal(outline.sections.length, 7);
    assert.equal(
      outline.sections.reduce((n, s) => n + s.minutes, 0),
      30,
    );
    assert.notEqual(
      outline.sections[2]?.summary,
      fallbackOutline({ ...input, flow: { ...input.flow, band: '9–12' } }).sections[2]?.summary,
    );
    const sections = [...outline.sections];
    [sections[1], sections[2]] = [sections[2]!, sections[1]!];
    sections[1] = { ...sections[1]!, title: 'Compare orbits' };
    const saved = confirmedOutlineSchema.parse(
      JSON.parse(
        JSON.stringify({
          ...outline,
          sections,
          format: input.format,
          language: input.language,
          models: input.models,
        }),
      ),
    );
    assert.deepEqual(saved.sections, sections);
  }
  assert.equal(suggestFlow('Solar system'), 'visual');
});
