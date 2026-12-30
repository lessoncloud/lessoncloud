/**
 * Reads the words out of a teacher's document. It runs in the browser for uploads, so the file never
 * has to be stored or fit a request, and on the server for a PDF behind a link.
 */
import type { Unzipped } from 'fflate';

export interface SourcePassage { id: string; page: number; text: string }
export interface DocumentText {
  passages: SourcePassage[];
  /** Pages or slides read. */
  pages: number;
  /** The document was longer than what is kept. */
  cut: boolean;
}
export type DocumentKind = 'pdf' | 'docx' | 'pptx' | 'text';

export const PASSAGE_LIMIT = 2500;
export const SOURCE_TEXT_LIMIT = 200_000;
export const MAX_PASSAGES = 400;
/** Refuses a small file that unpacks into something enormous. */
const UNPACKED_LIMIT = 60 * 1024 * 1024;

export const DOCUMENT_MIME: Record<DocumentKind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  text: 'text/plain',
};

/** What to do about a file that can't be used. */
export class DocumentError extends Error {}

const OTHER: Record<string, string> = {
  doc: 'This is an old Word file. Open it in Word, save it as .docx and upload that.',
  ppt: 'This is an old PowerPoint file. Open it in PowerPoint, save it as .pptx and upload that.',
  xls: 'Spreadsheets aren’t supported. Save it as a PDF, or copy the cells into Write notes.',
  xlsx: 'Spreadsheets aren’t supported. Save it as a PDF, or copy the cells into Write notes.',
  odt: 'OpenDocument files aren’t supported. Save it as .docx or PDF and upload that.',
  pages: 'Pages files aren’t supported. Export it as .docx or PDF and upload that.',
};

/** By name first: browsers often leave the type empty or wrong. Throws with advice when it can't be read. */
export function documentKind(name: string, mime = ''): DocumentKind {
  const extension = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
  if (extension === 'pdf' || extension === 'docx' || extension === 'pptx') return extension;
  if (['txt', 'md', 'markdown', 'csv'].includes(extension)) return 'text';
  const known = (Object.keys(DOCUMENT_MIME) as DocumentKind[]).find((k) => DOCUMENT_MIME[k] === mime);
  if (known && !OTHER[extension]) return known;
  throw new DocumentError(
    OTHER[extension] ??
      `${extension ? `.${extension} files aren’t` : 'This type of file isn’t'} supported. Use PDF, Word (.docx), PowerPoint (.pptx), text or an image.`,
  );
}

const clean = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\ufeff]/g, '')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Cuts pages into passages at a line or sentence end, up to the limits. */
export function toPassages(pages: readonly { page: number; text: string }[]): DocumentText {
  const passages: SourcePassage[] = [];
  let left = SOURCE_TEXT_LIMIT;
  let cut = false;
  let read = 0;
  for (const { page, text } of pages) {
    let rest = clean(text);
    while (rest) {
      if (left < 200 || passages.length >= MAX_PASSAGES) {
        cut = true;
        break;
      }
      const most = Math.min(PASSAGE_LIMIT, left);
      let at = rest.length;
      if (at > most) {
        const head = rest.slice(0, most);
        const end = Math.max(...['\n', '. ', '? ', '! ', '। '].map((mark) => head.lastIndexOf(mark)));
        const space = head.lastIndexOf(' ');
        at = end > most / 3 ? end + 1 : space > most / 3 ? space : most;
      }
      const piece = rest.slice(0, at).trim();
      rest = rest.slice(at).trim();
      if (piece) passages.push({ id: `p${passages.length + 1}`, page, text: piece });
      left -= at;
    }
    if (cut) break;
    read++;
  }
  return { passages, pages: read, cut };
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const point = (code: number) => (code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '');
export const decodeEntities = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (all, hex?: string, dec?: string, name?: string) =>
    hex ? point(parseInt(hex, 16)) : dec ? point(Number(dec)) : (ENTITY[name!.toLowerCase()] ?? all));

/** The words of an Office XML part. `w:`, `a:` and `m:` hold Word text, slide text and formulas. */
function officeText(xml: string, onPageBreak?: () => string) {
  let out = '';
  for (const m of xml.matchAll(
    /<(?:w|a|m):t(?:\s[^>]*)?>([^<]*)<\/(?:w|a|m):t>|<(w:tab|w:br|a:br|w:cr|w:lastRenderedPageBreak)\b[^>]*>|<\/(w:p|a:p|w:tc|a:tc)>/g,
  )) {
    if (m[1] !== undefined) out += decodeEntities(m[1]);
    else if (m[2] === 'w:tab') out += '\t';
    else if (m[2] === 'w:lastRenderedPageBreak') out += onPageBreak?.() ?? '';
    else out += '\n';
  }
  return out;
}

async function unpack(bytes: Uint8Array, wanted: (name: string) => boolean): Promise<Unzipped> {
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf)
    throw new DocumentError('This file is password-protected or in an old Office format. Remove the password, or save it again as .docx or .pptx.');
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b)
    throw new DocumentError('This file is damaged, or isn’t really a Word or PowerPoint file. Open it, save it again and upload that.');
  const { unzipSync } = await import('fflate');
  let size = 0;
  try {
    return unzipSync(bytes, {
      filter: (file) => {
        if (!wanted(file.name)) return false;
        size += file.originalSize;
        if (size > UNPACKED_LIMIT) throw new DocumentError('This file is too large to read. Split it and upload the part you need.');
        return true;
      },
    });
  } catch (error) {
    if (error instanceof DocumentError) throw error;
    throw new DocumentError('This file is damaged. Open it, save it again and upload that.');
  }
}

const PAGE_MARK = '\u000c';
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

async function docx(bytes: Uint8Array) {
  const files = await unpack(bytes, (name) => /^word\/(document|footnotes|endnotes)\.xml$/.test(name));
  const body = files['word/document.xml'];
  if (!body) throw new DocumentError('This isn’t a Word document. Save it again as .docx and upload that.');
  const pages = officeText(text(body), () => PAGE_MARK).split(PAGE_MARK).map((t, i) => ({ page: i + 1, text: t }));
  const notes = ['word/footnotes.xml', 'word/endnotes.xml'].flatMap((n) => (files[n] ? [officeText(text(files[n]))] : [])).join('\n');
  return clean(notes) ? [...pages, { page: pages.length, text: notes }] : pages;
}

async function pptx(bytes: Uint8Array) {
  const files = await unpack(bytes, (name) => /^ppt\/slides\/slide\d+\.xml$/.test(name));
  const slides = Object.keys(files)
    .map((name) => ({ name, page: Number(name.match(/(\d+)\.xml$/)![1]) }))
    .sort((a, b) => a.page - b.page);
  if (!slides.length) throw new DocumentError('This isn’t a PowerPoint presentation, or it has no slides.');
  return slides.map(({ name, page }) => ({ page, text: officeText(text(files[name]!)) }));
}

async function pdf(bytes: Uint8Array) {
  const { getDocumentProxy } = await import('unpdf');
  // The reader takes the bytes over, so it gets its own copy.
  const file = await getDocumentProxy(bytes.slice(), { verbosity: 0 }).catch((error: Error) => {
    throw new DocumentError(
      /password/i.test(`${error.name} ${error.message}`)
        ? 'This PDF is password-protected. Remove the password and upload it again.'
        : 'This PDF is damaged and can’t be opened. Save it again and upload that.',
    );
  });
  const pages: { page: number; text: string }[] = [];
  let length = 0;
  try {
    for (let page = 1; page <= file.numPages && length <= SOURCE_TEXT_LIMIT; page++) {
      const { items } = await (await file.getPage(page)).getTextContent();
      const words = items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('');
      length += words.length;
      pages.push({ page, text: words });
    }
  } finally {
    await file.loadingTask.destroy();
  }
  return pages;
}

const EMPTY: Record<DocumentKind, string> = {
  pdf: 'This PDF has no text in it: its pages are pictures, such as a scan. Use a PDF with selectable text, or paste the words into Write notes.',
  docx: 'This Word file has no text in it. If the words are inside pictures, paste them into Write notes.',
  pptx: 'These slides have no text in them. If the words are inside pictures, paste them into Write notes.',
  text: 'This file is empty.',
};

export async function readDocument(bytes: Uint8Array, kind: DocumentKind): Promise<DocumentText> {
  if (kind === 'pdf' && !text(bytes.subarray(0, 1024)).includes('%PDF-'))
    throw new DocumentError('This isn’t really a PDF. Save it again as a PDF and upload that.');
  if (kind === 'text' && bytes.includes(0) && !(bytes[0] === 0xff && bytes[1] === 0xfe))
    throw new DocumentError('This isn’t a plain text file.');
  const pages =
    kind === 'pdf' ? await pdf(bytes)
    : kind === 'docx' ? await docx(bytes)
    : kind === 'pptx' ? await pptx(bytes)
    : [{ page: 1, text: bytes[0] === 0xff && bytes[1] === 0xfe ? new TextDecoder('utf-16le').decode(bytes) : text(bytes) }];
  const result = toPassages(pages);
  if (result.passages.reduce((n, p) => n + p.text.length, 0) < 20) throw new DocumentError(EMPTY[kind]);
  return result;
}
