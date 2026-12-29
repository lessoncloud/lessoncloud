import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { AI_PROMPTS, aiPrompt, checkPrompt, diffWords, renderPrompt } from './ai-prompts';
import { promptHash } from './ai-prompt-store';

test('every built-in prompt is valid, and its text belongs to its version', () => {
  const lock = JSON.parse(readFileSync(join(__dirname, 'ai-prompts.lock.json'), 'utf8')) as Record<string, string>;
  assert.equal(new Set(AI_PROMPTS.map((p) => p.key)).size, AI_PROMPTS.length);
  for (const p of AI_PROMPTS) {
    assert.equal(checkPrompt(p, p.text), null, p.key);
    assert.equal(p.text, p.text.trim(), `${p.key} has space around it`);
    assert.equal(
      lock[`${p.key}@${p.version}`], promptHash(p.text),
      `${p.key}: the text changed. Bump its version, then run npm run prompts:lock.`,
    );
  }
});

test('values are inserted as they are, and blocks follow their value', () => {
  const text = 'Hi {{name}}.{{#a}} A {{name}}{{/a}}{{^a}} no A{{/a}}';
  assert.equal(renderPrompt(text, { name: '$& {{a}} {{#a}}', a: true }), 'Hi $& {{a}} {{#a}}. A $& {{a}} {{#a}}');
  assert.equal(renderPrompt(text, { name: 'x' }), 'Hi x. no A');
});

test('a text that would break a step is refused', () => {
  const def = aiPrompt('lesson.models')!;
  assert.match(checkPrompt(def, def.text.replace('{{max}}', 'five'))!, /\{\{max\}\} is missing/);
  assert.match(checkPrompt(def, def.text.replaceAll('"search"', '"find"'))!, /"search" is missing/);
  assert.match(checkPrompt(def, `${def.text} {{topic}}`)!, /isn’t a value/);
  assert.match(checkPrompt(def, def.text.replace('{{/named}}', ''))!, /no matching|inside it|isn’t/);
  assert.equal(checkPrompt(def, `${def.text}\nPrefer models a student could hold.`), null);
});

test('a comparison shows only the words that changed, and loses nothing', () => {
  const before = 'Write one or two sentences.\nEnd.';
  const after = 'Write one sentence.\nEnd. Now.';
  const parts = diffWords(before, after);
  assert.equal(parts.filter((p) => p.kind !== 'new').map((p) => p.text).join(''), before);
  assert.equal(parts.filter((p) => p.kind !== 'old').map((p) => p.text).join(''), after);
  assert.equal(parts[0]!.text, 'Write one ');
  assert.deepEqual(diffWords('same', 'same'), [{ kind: 'same', text: 'same' }]);
});
