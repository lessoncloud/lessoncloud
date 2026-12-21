import { createHash } from 'node:crypto';
import { streamLearningFile } from '@lessoncloud/db';
import { ServiceUnavailableError } from './errors';
import type { ApiReply, ApiRequest } from './router';

/** Call only after the owning source or authorized immutable release was resolved. */
export async function sendPrivateFile(
  request: ApiRequest,
  reply: ApiReply,
  path: string,
  mime: string,
  stagingDir: string,
  options: { revalidate?: boolean } = {},
) {
  // Private files are immutable per storage path, so the path identifies the bytes. Browsers
  // revalidate (no-cache) and a repeat visit costs a 304 instead of the whole model again.
  const etag = `"${createHash('sha256').update(path).digest('base64url').slice(0, 32)}"`;
  const range = typeof request.headers.range === 'string' ? request.headers.range : undefined;
  const ifNoneMatch = request.headers['if-none-match'];
  if (
    options.revalidate &&
    !range &&
    typeof ifNoneMatch === 'string' &&
    ifNoneMatch
      .split(',')
      .map((v) => v.trim())
      .includes(etag)
  )
    return reply.code(304).header('ETag', etag).header('Cache-Control', 'private, no-cache').send();
  try {
    const file = await streamLearningFile(path, stagingDir, range);
    if (file.contentRange) reply.code(206).header('Content-Range', file.contentRange);
    return reply
      .header('Accept-Ranges', 'bytes')
      .header('Content-Length', file.sizeBytes)
      .header('Cache-Control', options.revalidate ? 'private, no-cache' : 'private, no-store')
      .header('ETag', etag)
      .header('X-Content-Type-Options', 'nosniff')
      .type(mime)
      .send(file.body);
  } catch (error) {
    if (
      error instanceof RangeError ||
      (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 416
    )
      return reply
        .code(416)
        .send({ code: 'INVALID_RANGE', message: 'Requested bytes are outside this file.' });
    throw new ServiceUnavailableError(
      'Private file storage unavailable',
      'PRIVATE_STORAGE_UNAVAILABLE',
      {
        retryable: true,
        recovery:
          'Retry shortly. If the file remains unavailable, contact the workspace administrator.',
      },
    );
  }
}
