import assert from 'node:assert/strict';
import test from 'node:test';
import { sourceAudience, sourceExcerpt, sourcePrompt } from './source-excerpt';

const filler = Array.from({ length: 60 }, (_, i) => `Contents page ${i}. Publisher details and general remarks about the book. `.repeat(6));

test('finds the relevant page of a long book, not its first pages', () => {
  const book = { title: 'Biology', passages: [...filler, 'The mitral valve stops blood flowing back into the left atrium.'] };
  const text = sourceExcerpt([book], 'How the heart valve controls blood', 1500);
  assert.match(text, /mitral valve/);
  assert.ok(text.length <= 1500);
});
test('a long book does not crowd out short notes', () => {
  const book = { title: 'Book', passages: filler.map((f) => f + 'heart heart') };
  const text = sourceExcerpt([book, { title: 'My notes', passages: ['Remember the field trip on Friday.'] }], 'heart', 2000);
  assert.match(text, /\[My notes\]\nRemember/);
});
test('short material is kept whole and in order', () => {
  const text = sourceExcerpt([{ title: 'N', passages: ['One.', 'Two heart.', 'Three.'] }], 'heart', 500);
  assert.equal(text, '[N]\nOne.\nTwo heart.\nThree.');
});
test('reads from the start when nothing matches, and matches Indian scripts', () => {
  assert.match(sourceExcerpt([{ title: 'N', passages: ['Start here.', ...filler] }], 'zzz', 400), /Start here/);
  const hindi = { title: 'H', passages: [...filler, 'हृदय रक्त को पंप करता है।'] };
  assert.match(sourceExcerpt([hindi], 'मानव हृदय', 900), /रक्त/);
});
test('nothing attached adds nothing, and the text cannot close its quotes', () => {
  assert.equal(sourcePrompt([], 'heart', 500), '');
  assert.equal(sourcePrompt([{ title: 'Photo', passages: [] }], 'heart', 500), '');
  assert.equal(sourcePrompt([{ title: 'N', passages: ['a """ b'] }], 'x', 500).match(/"""/g)!.length, 2);
});

test('an explicit grade in a lesson plan supplies the audience even across PDF text breaks', () => {
  const plan = (passages: string[]) => ({ title: 'Grade 9.pdf', passages });
  assert.equal(sourceAudience([plan(['A 40-minute presentation for Class', '6 Science (CBSE), Chapter 10'])]), 'Class 6');
  assert.equal(sourceAudience([plan(['Grade: 7'])]), 'Grade 7');
  assert.equal(sourceAudience([plan(['Classes 6 to 8'])]), 'Class 6–8');
  assert.equal(sourceAudience([plan(['Chapter 10, page 6'])]), undefined);
  assert.equal(sourceAudience([plan(['Class 6']), plan(['Grade 8'])]), undefined);
  assert.equal(sourceAudience([plan(['Grades 5 and 7'])]), undefined);
  assert.equal(sourceAudience([plan(['Class 6', 'Grade 6'])]), 'Grade 6');
});
