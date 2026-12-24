import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '@lessoncloud/db';
import { ValidationError } from '../../../lib/errors';
import { ensureDomMatrix } from './dom-matrix';
import type { Passage } from './extract';

/** A package folder on disk. Bundlers rewrite `require.resolve` into module ids, so look it up. */
export function modulePath(...parts: string[]): string | undefined {
  return [REPO_ROOT, process.cwd(), join(process.cwd(), '../..')]
    .map((base) => join(base, 'node_modules', ...parts))
    .find((path) => existsSync(path));
}

export async function extractPdf(bytes: Uint8Array): Promise<Passage[]> {
  ensureDomMatrix();
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const fonts = modulePath('pdfjs-dist', 'standard_fonts');
  const loading = getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    useSystemFonts: false,
    ...(fonts ? { standardFontDataUrl: `${fonts.split('\\').join('/')}/` } : {}),
  });
  const pdf = await loading.promise.catch((error: Error) => {
    throw new ValidationError(
      error.name === 'PasswordException'
        ? 'This PDF is password protected. Remove the password and upload it again.'
        : 'This PDF could not be read. Export it again or paste the text as notes.',
    );
  });
  try {
    if (pdf.numPages > 50)
      throw new ValidationError('Use a PDF with at most 50 pages. Split larger files first.');
    const passages: Passage[] = [];
    let size = 0;
    for (let page = 1; page <= pdf.numPages; page++) {
      const content = await (await pdf.getPage(page)).getTextContent();
      const text = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .trim();
      size += text.length;
      if (size > 100_000)
        throw new ValidationError('This PDF has too much text. Upload a shorter section.');
      for (const [i, chunk] of (text.match(/[\s\S]{1,2500}/g) ?? []).entries())
        passages.push({ id: `page${page}_${i + 1}`, page, text: chunk });
    }
    if (size < 20)
      throw new ValidationError(
        'This PDF has no readable text. Scanned pages are not supported yet; paste notes instead.',
      );
    return passages;
  } finally {
    await pdf.destroy();
  }
}
