import { test } from 'node:test';
import assert from 'node:assert/strict';
import { besidePicture, factFromNote, withNoteFacts, withoutVisualStage, guidedSlides } from './slide-layouts';

test('a teacher note becomes an on-screen fact, and instructions stay off screen', () => {
  assert.equal(
    factFromNote('State that ice is less dense than liquid water and expands when freezing. Ask why.'),
    'Ice is less dense than liquid water and expands when freezing.',
  );
  assert.equal(factFromNote('Ask students to predict how particle spacing changes.'), '');
  assert.equal(factFromNote('Gas particles spread out to fill any container.'), 'Gas particles spread out to fill any container.');
  assert.ok(factFromNote('State that ' + 'word '.repeat(40), 25).endsWith('…'));
});

test('placeholder slides show the fact from their note; slides without a visual leave the stage', () => {
  const [hero, reasoning] = guidedSlides({ kind: 'visual', index: 0 },
    { title: 'Surprising ice', body: 'The teacher shares a fact.', parts: [] },
    'State that ice floats because it is less dense than water. Ask why.');
  assert.equal(hero!.text, 'Ice floats because it is less dense than water.');
  const filled = withNoteFacts([{ ...reasoning!, text: '', say: 'Explain that particles slow down as water cools.' }]);
  assert.equal(filled[0]!.text, 'Particles slow down as water cools.');
  assert.equal(withoutVisualStage([hero!])[0]!.scene, 'spotlight');
});

test('slides with a picture put the words beside it, never over it', () => {
  const slide = { step: 'Look', question: 'What do you see?', text: '', say: '', blocks: [] };
  assert.deepEqual(besidePicture([slide, { ...slide, scene: 'stage' }, { ...slide, scene: 'spotlight' }]).map((s) => s.scene), ['split', 'split', 'spotlight']);
});
