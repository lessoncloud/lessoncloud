import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampWidth, readPanels, startState, withFocus, withOpen } from './editor-panels';

test('a damaged or old saved arrangement falls back to the first one', () => {
  assert.deepEqual(readPanels('{oops', 1440), startState(1440));
  assert.deepEqual(readPanels(null, 1440), startState(1440));
  const read = readPanels('{"width":{"outline":9999,"slides":"x"},"open":{"assistant":true}}', 1440);
  assert.equal(read.width.outline, 360);
  assert.equal(read.width.slides, startState(1440).width.slides);
  assert.equal(read.open.assistant, true);
  assert.equal(read.open.outline, true);
});

test('focus closes every panel and brings the same ones back', () => {
  const start = withOpen(startState(1440), 'assistant', true);
  const focused = withFocus(start);
  assert.ok(Object.values(focused.open).every((open) => !open));
  assert.deepEqual(withFocus(focused), start);
  // Opening one panel leaves focus with just that panel.
  assert.deepEqual(withOpen(focused, 'slides', true).before, null);
});

test('widths stay within their limits', () => {
  assert.equal(clampWidth('assistant', 10), 260);
  assert.equal(clampWidth('assistant', 300.4), 300);
});
