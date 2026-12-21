/**
 * Serves marketplace thumbnail images.
 *
 * Why this is a route handler rather than a file in `public/`:
 *
 * Next's production server enumerates `public/` **once, at boot**. A thumbnail generated afterwards
 * — which is exactly what `scripts/render-thumbnails.mjs` does, because a render needs a browser and
 * therefore cannot run inside the web server — is served as 404 until the server restarts. That
 * silently emptied every marketplace card whose render was produced after the last deploy, which is
 * the single worst failure mode for a visual catalogue.
 *
 * Reading the file per request removes the boot-time coupling entirely, and lets the response carry
 * a content type and cache policy of its own. The images are content-addressed by CID, so they are
 * immutable: a given URL can never mean different bytes.
 */
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { assetStore, s3Configuration } from '@lessoncloud/storage';
import { internalApiResponse } from '../../../server/internal-api';

/** Content addressing means a thumbnail is always a file lookup, never a database query. */
export const dynamic = 'force-dynamic';

/**
 * Repo-root `.thumbnails/` by default. A container build lays
 * the tree out differently, so `THUMBNAIL_DIR` overrides it rather than hard-coding one layout.
 */
const THUMBNAIL_DIR = process.env.THUMBNAIL_DIR
  ? resolve(process.env.THUMBNAIL_DIR)
  : resolve(process.cwd(), '.thumbnails');

/**
 * A CID is base32 (bafy…) or base58 (Qm…) — letters and digits only, no separators. Validating it
 * before touching the filesystem is what makes path traversal (`../.env`) unrepresentable rather
 * than merely unlikely.
 */
const CID_PATTERN = /^[a-zA-Z0-9]{32,128}$/;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ cid: string }> },
): Promise<Response> {
  const { cid } = await params;

  if (!CID_PATTERN.test(cid)) {
    return new Response('Not found', { status: 404 });
  }

  const authHeaders = new Headers();
  for (const key of ['cookie', 'authorization']) {
    const value = request.headers.get(key);
    if (value) authHeaders.set(key, value);
  }
  try {
    const access = await internalApiResponse(`/content/${cid}/access`, {
      headers: authHeaders,
      signal: AbortSignal.timeout(5000),
    });
    if (!access.ok)
      return new Response('Not found', {
        status: access.status === 401 ? 401 : 404,
        headers: { 'cache-control': 'private, no-store' },
      });
  } catch {
    return new Response('Preview unavailable', { status: 503 });
  }
  if (s3Configuration(process.env)) {
    try {
      const stored = await assetStore().get(`thumbnails/${cid}.jpg`);
      const webStream = Readable.toWeb(stored.body) as ReadableStream<Uint8Array>;
      return new Response(webStream, {
        status: 200,
        headers: {
          'content-type': stored.mime || 'image/jpeg',
          'cache-control': 'private, no-store',
        },
      });
    } catch {
      // Missing S3 thumbnail falls through to local cache or placeholder.
    }
  }
  try {
    const bytes = await readFile(join(THUMBNAIL_DIR, `${cid}.jpg`));
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'content-type': 'image/jpeg',
        // Immutable: the URL is the content hash, so a stale copy is impossible by construction.
        'cache-control': 'private, no-store',
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    // A valid asset can await rendering. Keep the preview explicit and briefly
    // cached so a newly generated image replaces it without a server restart.
    return new Response(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#f4f5f8"/><path d="m200 92 46 27v54l-46 27-46-27v-54zM154 119l46 27 46-27M200 146v54" fill="none" stroke="#b4b8cc" stroke-width="2" stroke-linejoin="round"/><text x="200" y="240" text-anchor="middle" fill="#8a8d9b" font-family="system-ui,sans-serif" font-size="13">Preview on its way</text></svg>',
      {
        headers: { 'content-type': 'image/svg+xml', 'cache-control': 'private, no-store' },
      },
    );
  }
}
