import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { DocumentError, documentKind, readDocument, SOURCE_TEXT_LIMIT, toPassages } from './document-text';

const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));

test('a Word file is read with its pages, tables, formulas and special characters', async () => {
  const xml = `<w:document><w:body><w:p><w:r><w:t>Plants &amp; water</w:t></w:r><w:r><w:t xml:space="preserve"> move &#x2192; up</w:t></w:r></w:p>
    <w:tbl><w:tc><w:p><w:r><w:t>Xylem</w:t></w:r></w:p></w:tc></w:tbl>
    <w:p><w:r><w:lastRenderedPageBreak/><w:t>Second page about phloem</w:t></w:r><m:oMath><m:r><m:t>E=mc</m:t></m:r></m:oMath></w:p></w:body></w:document>`;
  const { passages, pages, cut } = await readDocument(zip({ 'word/document.xml': xml, 'word/media/a.png': 'x' }), 'docx');
  assert.deepEqual(passages.map((p) => p.page), [1, 2]);
  assert.match(passages[0]!.text, /^Plants & water move → up\n+Xylem$/);
  assert.equal(passages[1]!.text, 'Second page about phloemE=mc');
  assert.deepEqual([pages, cut], [2, false]);
});

test('slides are read in number order', async () => {
  const slide = (t: string) => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`;
  const { passages } = await readDocument(zip({ 'ppt/slides/slide10.xml': slide('Tenth slide'), 'ppt/slides/slide2.xml': slide('The second slide') }), 'pptx');
  assert.deepEqual(passages.map((p) => [p.page, p.text]), [[2, 'The second slide'], [10, 'Tenth slide']]);
});

test('a PDF is read, and one without words says so', async () => {
  const pdf = (content: string) => {
    const parts = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
      '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
      `<</Length ${content.length}>>stream\n${content}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
    let out = '%PDF-1.4\n';
    const at = parts.map((p, i) => { const o = out.length; out += `${i + 1} 0 obj${p}endobj\n`; return o; });
    const start = out.length;
    out += `xref\n0 6\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`;
    return strToU8(out);
  };
  const { passages } = await readDocument(pdf('BT /F1 12 Tf 20 200 Td (Light bends when it enters glass) Tj ET'), 'pdf');
  assert.equal(passages[0]!.text, 'Light bends when it enters glass');
  await assert.rejects(readDocument(pdf(''), 'pdf'), /pages are pictures/);
});

test('files that can’t be used say what to do', async () => {
  assert.equal(documentKind('Notes.DOCX', ''), 'docx');
  assert.equal(documentKind('readme.md', 'text/markdown'), 'text');
  assert.throws(() => documentKind('old.doc', 'application/msword'), /save it as \.docx/);
  assert.throws(() => documentKind('song.mp3', 'audio/mpeg'), /\.mp3 files aren’t supported/);
  await assert.rejects(readDocument(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), 'docx'), /password-protected/);
  await assert.rejects(readDocument(strToU8('hello there, not a zip'), 'docx'), DocumentError);
  await assert.rejects(readDocument(zip({ 'xl/workbook.xml': '<x/>' }), 'docx'), /isn’t a Word document/);
  await assert.rejects(readDocument(strToU8('   '), 'text'), /empty/);
});

test('a long document is cut at the limit, never inside a word', () => {
  const { passages, cut } = toPassages([{ page: 1, text: 'photosynthesis makes sugar. '.repeat(12_000) }]);
  assert.equal(cut, true);
  assert.ok(passages.reduce((n, p) => n + p.text.length, 0) <= SOURCE_TEXT_LIMIT);
  assert.ok(passages.slice(0, -1).every((p) => p.text.endsWith('.')));
});
