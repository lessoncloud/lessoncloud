import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { AgentActivity } from '../src/components/agent-activity';

it('keeps pending chat feedback quiet and hides execution details by default', () => {
  const html = renderToStaticMarkup(createElement(AgentActivity, {
    compact: true, status: 'queued', steps: [],
  }));
  expect(html).toContain('Thinking');
  expect(html).not.toContain('Getting started');
  expect(html).not.toContain('Waiting for the learning agent');
  expect(html).toContain('aria-expanded="false"');
  expect(html).not.toContain('<ol');
});
