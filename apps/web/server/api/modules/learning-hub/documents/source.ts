/** Reads the text of one private source. No AI is involved, so the web app does it directly. */
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
  isLearningStoragePath,
  learningStorageRoot,
  readLearningFile,
  withTenant,
  writeLearningFile,
  type Prisma,
} from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';
import { NotFoundError, ValidationError } from '../../../lib/errors';
import { downloadPublicSource } from './download';
import { extractOffice, extractWebPage, textPassages, type Passage } from './extract';
import { extractPdf } from './pdf';

const MAX_BYTES = 10 * 1024 * 1024;

/** The title a web page gives itself (og:title, else <title>), as plain text, or null. */
export function htmlTitle(bytes: Buffer): string | null {
  const head = bytes.subarray(0, 200_000).toString('utf8');
  const raw =
    head.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)["']/i)?.[1] ??
    head.match(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:title["']/i)?.[1] ??
    head.match(/<title[^>]*>([^<]{1,400})<\/title>/i)?.[1];
  if (!raw) return null;
  const text = raw
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d{1,6});/g, (_, n: string) =>
      Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : '',
    )
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.slice(0, 200) : null;
}

export async function readPassages(bytes: Buffer, mime: string): Promise<Passage[]> {
  if (mime === 'application/pdf' && bytes.subarray(0, 5).toString() === '%PDF-')
    return extractPdf(bytes);
  if (mime.includes('openxmlformats-officedocument')) return extractOffice(bytes, mime);
  if (mime === 'text/html' || mime === 'application/xhtml+xml') return extractWebPage(bytes);
  if (mime === 'text/plain') return textPassages(bytes.toString('utf8'));
  throw new ValidationError(
    'This type of file cannot be read. Use a PDF, DOCX, PPTX, text file or web page.',
  );
}

export async function extractSource(p: AuthPrincipal, sourceId: string, stagingDir: string) {
  const source = await withTenant(p.tenantId, (db) =>
    db.learningSource.findFirst({ where: { id: sourceId, ownerId: p.userId } }),
  );
  if (!source) throw new NotFoundError('Private source');
  const metadata = { ...((source.metadata ?? {}) as Record<string, unknown>) };
  let { mime, storagePath } = source;
  let bytes: Buffer;
  let title: string | null = null;
  if (typeof metadata.url === 'string') {
    const page = await downloadPublicSource(metadata.url);
    bytes = page.bytes;
    mime = page.mime;
    metadata.resolvedUrl = page.url;
    // A link starts out named by its address. Use the page's own title unless it was renamed.
    const url = new URL(metadata.url);
    if (mime === 'text/html' && source.title === url.hostname + url.pathname.slice(0, 120))
      title = htmlTitle(bytes);
  } else {
    if (!storagePath || !isLearningStoragePath(storagePath, stagingDir))
      throw new ValidationError('The uploaded file is missing. Upload it again.');
    bytes = await readLearningFile(storagePath, stagingDir, MAX_BYTES);
  }
  const passages = await readPassages(bytes, mime);
  if (passages.reduce((n, passage) => n + passage.text.length, 0) < 20)
    throw new ValidationError('This source has too little readable text.');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (typeof metadata.url === 'string')
    // Named by content: importing a page again after it changed must not collide with the old copy.
    storagePath = await writeLearningFile(
      join(learningStorageRoot(stagingDir), p.tenantId, `${sourceId}-${sha256.slice(0, 12)}`),
      bytes,
      stagingDir,
      mime,
    );
  await withTenant(p.tenantId, (db) =>
    db.learningSource.update({
      where: { id: sourceId },
      data: {
        ...(title ? { title } : {}),
        passages: passages as unknown as Prisma.InputJsonValue,
        status: 'ready',
        error: null,
        mime,
        storagePath,
        metadata: {
          ...metadata,
          sha256,
          extractionVersion: 1,
        } as Prisma.InputJsonValue,
      },
    }),
  );
  return { sourceId, passages: passages.length };
}
