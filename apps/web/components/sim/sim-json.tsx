'use client';
import { useEffect, useState } from 'react';
import { checkSim, simLayer, type SimLayer } from '@lessoncloud/types/scene';
import type { Project } from '../../lib/experience-scene';

/**
 * The simulation layer as JSON, for looking at what the AI built or fine-tuning it by hand.
 * Apply checks it first: a broken description never reaches the scene.
 */
export function SimJson({ doc, onApply }: { doc: Project; onApply: (sim: SimLayer | undefined) => void }) {
  const current = doc.sim ? JSON.stringify(doc.sim, null, 2) : '';
  const [text, setText] = useState(current);
  const [message, setMessage] = useState('');
  useEffect(() => setText(current), [current]);
  function apply() {
    if (!text.trim()) {
      onApply(undefined);
      setMessage('Simulation removed.');
      return;
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch (e) {
      setMessage('That is not valid JSON: ' + (e instanceof Error ? e.message : ''));
      return;
    }
    const parsed = simLayer.safeParse(value);
    if (!parsed.success) {
      setMessage(
        'Not applied: ' +
          parsed.error.issues
            .slice(0, 3)
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join('; '),
      );
      return;
    }
    const problems = checkSim({ ...doc, sim: parsed.data });
    onApply(parsed.data);
    setMessage(problems.length ? `Applied, with ${problems.length} warning(s): ${problems.slice(0, 3).join(' ')}` : 'Applied.');
  }
  return (
    <details>
      <summary>Simulation (JSON)</summary>
      <p>What the AI built: shapes, components, values, behaviours and controls. Edit and press Apply.</p>
      <textarea
        aria-label="Simulation JSON"
        spellCheck={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
        style={{ height: 260, fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 12, whiteSpace: 'pre' }}
      />
      <div>
        <button type="button" onClick={apply} disabled={text === current}>
          Apply
        </button>
        <button type="button" onClick={() => setText(current)} disabled={text === current}>
          Revert
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </details>
  );
}
