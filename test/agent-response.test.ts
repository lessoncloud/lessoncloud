import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { AgentResponse } from '../src/components/agent-response';
it('keeps spaced questions in one ordered list instead of restarting every number', () => {
  const html = renderToStaticMarkup(
    createElement(AgentResponse, {
      content: '1. Audience?\n\n2. Learning goal?\n\n3. Preferred format?',
    }),
  );
  expect(html.match(/<ol/g) ?? []).toHaveLength(1);
  expect(html.match(/<li>/g) ?? []).toHaveLength(3);
});
it('renders explanations with semantic structure and only inert model content', () => {
  const html = renderToStaticMarkup(
    createElement(AgentResponse, {
      content:
        '# Explore\n\n1. **Cube** has faces.\n2. `Sphere` is curved.\n\n<img src=x onerror=alert(1)>\n\n```js\nalert(1)\n```',
    }),
  );
  expect(html).toContain('<h3>Explore</h3>');
  expect(html).toContain('<ol><li><strong>Cube</strong>');
  expect(html).toContain('<code>Sphere</code>');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('<script');
  expect(html).toContain('&lt;img');
  expect(html).toContain('<pre><code>alert(1)</code></pre>');
});
it('turns attached reference IDs into source names without inventing references', () => {
  const html = renderToStaticMarkup(
    createElement(AgentResponse, {
      content: 'Source: source-123, passage p1. Unknown: source-456.',
      sources: [{ sourceId: 'source-123', passageId: 'p1', title: 'Geometry notes', page: 1 }],
    }),
  );
  expect(html).toContain('Source: Geometry notes');
  expect(html).not.toContain('source-123');
  expect(html).toContain('source-456');
});
it('renders model tables, rules, italics and <br> cells without passing HTML through', () => {
  const html = renderToStaticMarkup(
    createElement(AgentResponse, {
      content:
        'Plan\n\n---\n\n| Time | Activity |\n|------|----------|\n| **0–5 min** | Ask: *“Why?”*<br>Discuss |\n| 5–10 min | <b>x</b> |\n\nKeep 2 * 3 * 4 literal.',
    }),
  );
  expect(html).toContain('<hr/>');
  expect(html).toContain('<th>Time</th>');
  expect(html).toContain('<td><strong>0–5 min</strong></td>');
  expect(html).toContain('<em>“Why?”</em><br/>Discuss');
  expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  expect(html).toContain('2 * 3 * 4');
  expect(html).not.toContain('|------|');
});
