import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendPresentationSlide,
  duplicatePresentationSlide,
  movePresentationSlide,
  presentationDeckSchema,
  removePresentationSlide,
  scaffoldDeck,
} from './presentation-templates';

const deck = () => scaffoldDeck('look-closely', {
  title: 'The human heart',
  body: 'Blood moves through the heart in a one-way path.',
  parts: [],
});

test('presentation slide edits can be reordered and persisted with basic formatting', () => {
  const original = deck();
  const formatted = {
    ...original,
    slides: original.slides.map((slide, index) => index === 0
      ? { ...slide, textSize: 'large' as const, alignment: 'center' as const }
      : slide),
  };
  const moved = movePresentationSlide(formatted, 0, 1);
  assert.equal(moved.slides[1]?.textSize, 'large');
  const saved = presentationDeckSchema.parse(JSON.parse(JSON.stringify(moved)));
  assert.deepEqual(saved, moved);
});

test('presentation slide add, duplicate and remove respect deck limits', () => {
  const original = deck();
  const duplicated = duplicatePresentationSlide(original, 1);
  assert.equal(duplicated.slides.length, original.slides.length + 1);
  assert.deepEqual(duplicated.slides[1], duplicated.slides[2]);

  const removed = removePresentationSlide(duplicated, 1);
  assert.equal(removed.slides.length, original.slides.length);
  assert.deepEqual(removed.slides[1], original.slides[1]);

  const slide = { step: 'Extra', question: 'What changed?', text: '', say: '', blocks: [] };
  let capped = original;
  while (capped.slides.length < 6) capped = appendPresentationSlide(capped, slide);
  assert.equal(appendPresentationSlide(capped, slide).slides.length, 6);
  let minimum = capped;
  while (minimum.slides.length > 2) minimum = removePresentationSlide(minimum, 0);
  assert.equal(removePresentationSlide(minimum, 0).slides.length, 2);
});

