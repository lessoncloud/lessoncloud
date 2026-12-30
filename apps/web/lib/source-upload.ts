/** Adds a file to My sources. Its words are read here, in the browser, so size and hosting limits don't apply. */
import { apiFetch } from './api';
import { DOCUMENT_MIME, DocumentError, documentKind, readDocument } from './document-text';

export const SOURCE_ACCEPT = '.pdf,.docx,.pptx,.txt,.md,.csv,image/png,image/jpeg,image/webp';
export const SOURCE_FORMATS = 'PDF, Word (.docx), PowerPoint (.pptx), text or an image. Up to 50 MB.';
const MAX_FILE = 50 * 1024 * 1024;
const IMAGE_SIDE = 1600;

export interface UploadedSource { id: string; title: string; /** Something the person should know about it. */ note?: string }

async function smallImage(file: File): Promise<string> {
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new DocumentError(
      /\.hei[cf]$/i.test(file.name)
        ? 'iPhone HEIC photos aren’t supported. Save it as JPEG or PNG and upload that.'
        : 'This image is damaged or in a format that can’t be read. Save it as PNG or JPEG and upload that.',
    );
  });
  const scale = Math.min(1, IMAGE_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.88));
  // Safari can't write WebP and answers with a large PNG.
  let made = await blob('image/webp');
  if (made?.type !== 'image/webp') made = await blob('image/jpeg');
  if (!made) throw new DocumentError('This image couldn’t be read. Save it as PNG or JPEG and upload that.');
  const url = await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(made);
  });
  return url.slice(url.indexOf(',') + 1);
}

export async function uploadSource(file: File): Promise<UploadedSource> {
  if (file.size > MAX_FILE) throw new DocumentError('Files can be up to 50 MB. Split it and upload the part you need.');
  if (!file.size) throw new DocumentError('This file is empty.');
  const title = file.name.trim().slice(0, 200) || 'Untitled';
  if (/^image\//.test(file.type) || /\.(png|jpe?g|webp|hei[cf])$/i.test(file.name)) {
    const { source } = await apiFetch<{ source: UploadedSource }>('/learning/sources/images', {
      method: 'POST',
      body: { title, data: await smallImage(file) },
    });
    return source;
  }
  const kind = documentKind(file.name, file.type);
  const { passages, pages, cut } = await readDocument(new Uint8Array(await file.arrayBuffer()), kind);
  const { source } = await apiFetch<{ source: UploadedSource }>('/learning/sources/documents', {
    method: 'POST',
    body: { title, mime: DOCUMENT_MIME[kind], size: file.size, pages: Math.max(1, pages), cut, passages },
  });
  return cut
    ? { ...source, note: `${title} is long, so Leo uses the first ${passages.at(-1)!.page} pages. For a later chapter, upload that chapter on its own.` }
    : source;
}
