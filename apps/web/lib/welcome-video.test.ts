import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WELCOME_CHAPTERS, chapterAt } from './welcome-video';

test('the film marks the part being shown', () => {
  assert.equal(chapterAt(0), -1);
  assert.equal(chapterAt(3.9), -1);
  WELCOME_CHAPTERS.forEach((chapter, i) => assert.equal(chapterAt(chapter.at), i));
  assert.equal(chapterAt(31), WELCOME_CHAPTERS.length - 1);
});
