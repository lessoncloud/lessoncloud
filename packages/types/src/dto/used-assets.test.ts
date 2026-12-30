import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectUsed } from './used-assets';

const pic = { kind: 'picture', sourceId: 'p1', title: 'Stomata', caption: 'Swollen cells open the pore.' };
test('books, models, pictures and files are listed once with every lesson that uses them', () => {
  const lesson = (id: string, pages: number[]) => ({
    id, title: `Lesson ${id}`,
    references: JSON.stringify([{ kind: 'textbook', title: 'Science', board: 'CBSE', class: '10', pages }, { kind: 'model', title: 'Leaf' },
      { kind: 'web', title: 'Leaf', url: 'https://en.wikipedia.org/wiki/Leaf', site: 'Wikipedia', read: '2026-12-30' }]),
    visuals: JSON.stringify([pic, { kind: 'private', sourceId: 'm1', title: 'Leaf' }, { kind: 'none' }]),
    scenes: JSON.stringify([{ kind: 'model', privateModelId: 'm1' }]), sourceIds: '["f1","gone"]',
  });
  const used = collectUsed(
    [lesson('a', [12]), lesson('b', [13]), { id: 'old', title: 'Old', references: null, visuals: null, scenes: 'broken', sourceIds: null }],
    [
      { id: 'm1', title: 'Leaf section', mime: 'model/gltf-binary', thumbnail: true, views: null, author: 'Maya', license: 'CC BY' },
      { id: 'f1', title: 'Notes.pdf', mime: 'application/pdf', thumbnail: false, views: null, author: null, license: null },
    ],
  );
  assert.deepEqual(used.books.map((b) => [b.book.pages, b.lessons.length]), [[[12, 13], 2]]);
  assert.deepEqual(used.pages.map((p) => [p.page.site, p.lessons.length]), [['Wikipedia', 2]]);
  assert.deepEqual(used.models.map((m) => [m.title, m.credit, m.thumbnailUrl, m.lessons.length]), [['Leaf section', 'by Maya · CC BY', '/api/v1/learning/library/m1/thumbnail', 2]]);
  assert.deepEqual([used.pictures.length, used.pictures[0]!.lessons.length, used.files.length, used.files[0]!.title], [1, 2, 1, 'Notes.pdf']);
});
