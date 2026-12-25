import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import {
  capability,
  MssClient,
  MssError,
  type Completed,
  type Kind,
  type Link,
  type Part,
  type Progress,
  type Upload,
} from './mss';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import { z } from 'zod';

export const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex');
export const savedLink = z.object({
  kind: z.enum(['glb', 'usdz', 'thumbnail']),
  modelId: z.string().uuid(),
  attachmentId: z.string().uuid(),
});
export function completedLink(value: Completed, kind: Kind): Link {
  return savedLink.parse({ modelId: value.model.id, attachmentId: value.attachment.id, kind });
}
/**
 * The scene's attachment that is live now. A model saved again, or re-imported, gets a new
 * attachment in MSS while our record still names the old one; match it by its file first, then
 * take the newest live attachment of the same kind, rather than failing with "not found".
 */
export async function liveLink(client: MssClient, sceneId: string, link: Link): Promise<Link> {
  const live = (await client.listSceneAttachments(sceneId)).filter((a) => !a.detachedAt && a.kind === link.kind);
  const exact = live.find((a) => a.id === link.attachmentId && a.modelId === link.modelId);
  const sameFile = live.find((a) => a.modelId === link.modelId);
  const newest = [...live].sort((x, y) => String(y.createdAt ?? '').localeCompare(String(x.createdAt ?? '')))[0];
  const found = exact ?? sameFile ?? newest;
  if (!found) throw new NotFoundError('Model attachment');
  return { ...link, attachmentId: found.id, modelId: found.modelId };
}

export async function activeUrl(
  client: MssClient,
  sceneId: string,
  link: Link,
  method: 'GET' | 'HEAD' = 'GET',
  ttl: 300 | 900 = 300,
) {
  return client.readUrl((await liveLink(client, sceneId, link)).modelId, ttl, method);
}

// The caller authorizes the owner and job before opening an export. Stage the
// package until this iterator has finished verifying the last byte.
export async function* verifiedChunks(
  client: MssClient,
  sceneId: string,
  link: Link,
  size: number,
  sha: string,
  purpose: 'verify' | 'offline',
) {
  if (
    link.kind !== 'glb' ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    !/^[a-f0-9]{64}$/.test(sha)
  )
    throw new ValidationError('Invalid GLB metadata');
  const ttl = purpose === 'offline' ? 900 : 300;
  for (let attempt = 0; attempt < 2; attempt++) {
    const url = await activeUrl(client, sceneId, link, 'GET', ttl);
    const response = await fetch(url, {
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      // At least a minute, and more for big files over the slow tunnel (about 100 KB/s).
      signal: AbortSignal.timeout(Math.max(60_000, Math.ceil(size / 100))),
    }).catch(() => null);
    if (response && [401, 403].includes(response.status) && attempt === 0) {
      await response.body?.cancel();
      continue;
    }
    if (!response?.ok || !response.body)
      throw new MssError(502, 'DOWNLOAD_FAILED', 'Could not verify stored model');
    const reader = response.body.getReader(),
      hash = createHash('sha256');
    let offset = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        offset += value.length;
        if (offset > size) throw new ValidationError('Stored model exceeded its declared size');
        hash.update(value);
        yield value;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    if (offset !== size || hash.digest('hex') !== sha)
      throw new ValidationError('Stored model failed verification');
    return;
  }
}

export async function download(
  client: MssClient,
  sceneId: string,
  link: Link,
  size: number,
  sha: string,
) {
  const data = Buffer.alloc(size);
  let offset = 0;
  for await (const chunk of verifiedChunks(client, sceneId, link, size, sha, 'verify')) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  return data;
}

export function publicPart(part: Part) {
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(part.headers)) {
    if (
      /^(authorization|cookie|host|cf-access-.*|x-signature|x-timestamp|x-content-sha256)$/i.test(
        key,
      )
    )
      throw new Error('Unexpected MSS part header');
    if (key.toLowerCase() !== 'content-length') headers[key] = value;
  }
  return {
    partNumber: part.partNumber,
    url: capability(part.url),
    headers,
    method: 'PUT' as const,
  };
}

async function poll(client: MssClient, id: string) {
  try {
    return await client.getUpload(id);
  } catch (e) {
    if (e instanceof MssError && e.status === 422)
      throw new ValidationError('Verification failed. Start a fresh upload.');
    // A slow status check means "not known yet", not failure: the caller asks again.
    if (e instanceof MssError && e.code === 'TIMEOUT') return null;
    throw e;
  }
}

export async function finish(
  client: MssClient,
  id: string,
  sleep: (ms: number) => Promise<void> = delay,
) {
  let result: Progress | null;
  try {
    result = await client.finalizeUpload(id);
  } catch (error) {
    if (error instanceof MssError && error.code !== 'TIMEOUT') {
      if (error.status === 409)
        throw new ConflictError(
          'Upload parts are incomplete. Finish uploading before retrying.',
          'MSS_INCOMPLETE',
        );
      if (error.status === 422)
        throw new ValidationError('Upload verification failed. Start a fresh upload.');
      throw error;
    }
    // An ambiguous POST may already have succeeded. Never replay it on a network error.
    result = await poll(client, id);
  }
  // Keep one request short: ask for up to a minute, then report "still verifying" so the
  // browser can ask again instead of waiting on a single long request.
  const complete = (value: Progress | null) =>
    !!value && 'model' in value && 'attachment' in value;
  const deadline = Date.now() + 60_000;
  for (let i = 0; i < 24 && !complete(result) && Date.now() < deadline; i++) {
    await sleep(Math.min(2000 * 2 ** i, 8000));
    result = (await poll(client, id)) ?? result;
  }
  if (!result || !('model' in result && 'attachment' in result))
    throw new ConflictError(
      'Verification still in progress. Check again shortly.',
      'MSS_VERIFYING',
    );
  return result;
}

/**
 * Only the GLB's 20-byte header and its JSON chunk, read with two ranged requests: enough to
 * inspect the model without fetching every texture and mesh over the tunnel. Returns null if
 * MSS does not serve ranges or the header looks wrong, so the caller can fall back to a full
 * download.
 */
export async function readGlbHead(client: MssClient, sceneId: string, link: Link, size: number) {
  const url = await activeUrl(client, sceneId, link, 'GET');
  const range = async (from: number, to: number) => {
    const response = await fetch(url, {
      headers: { Range: `bytes=${from}-${to}` },
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status !== 206) {
      await response.body?.cancel();
      return null;
    }
    return Buffer.from(await response.arrayBuffer());
  };
  const header = await range(0, 19);
  if (!header || header.length !== 20) return null;
  const json = header.readUInt32LE(12);
  if (json <= 0 || json > 8 * 1024 * 1024 || 20 + json > size) return null;
  const body = await range(20, 19 + json);
  if (!body || body.length !== json) return null;
  return Buffer.concat([header, body]);
}

export async function uploadBytes(
  client: MssClient,
  input: Omit<Upload, 'sha256' | 'bytes'>,
  data: Buffer,
  onProgress: (fraction: number) => void = () => {},
) {
  const created = await client.createUpload({ ...input, sha256: digest(data), bytes: data.length });
  if (created.status === 'exists') return completedLink(created, input.kind);
  const { partSize, parts, uploadId } = created;
  if (
    !Number.isSafeInteger(partSize) ||
    partSize <= 0 ||
    new Set(parts.map((p) => p.partNumber)).size !== parts.length ||
    parts.length !== Math.ceil(data.length / partSize)
  )
    throw new Error('Invalid MSS part layout');
  let sent = 0,
    next = 0;
  async function send(part: Part) {
    const start = (part.partNumber - 1) * partSize;
    if (!Number.isSafeInteger(start) || start < 0 || start >= data.length)
      throw new Error('Invalid MSS part number');
    const bytes = data.subarray(start, start + partSize);
    for (let attempt = 0; attempt < 2; attempt++) {
      const descriptor = attempt ? await client.refreshPartUrl(uploadId, part.partNumber) : part;
      if (descriptor.partNumber !== part.partNumber) throw new Error('Incorrect MSS part');
      const { url, headers } = publicPart(descriptor);
      const res = await fetch(url, {
        method: 'PUT',
        body: new Uint8Array(bytes),
        headers,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(60_000),
      }).catch(() => null);
      if (res?.ok) break;
      if (attempt) throw new MssError(502, 'PART_FAILED', 'MSS upload failed');
    }
    sent += bytes.length;
    onProgress(sent / data.length);
  }
  // Several parts at once: one connection through the tunnel is the slow part.
  await Promise.all(
    Array.from({ length: Math.min(4, parts.length) }, async () => {
      while (next < parts.length) await send(parts[next++]!);
    }),
  );
  return completedLink(await finish(client, uploadId), input.kind);
}

export async function lookup(client: MssClient, uid: string, kind: Kind) {
  try {
    return await client.getBySketchfab(uid, kind);
  } catch (e) {
    if (e instanceof MssError && e.status === 404) return null;
    throw e;
  }
}

// Call only for a fresh destination, or after taking an exclusive scene claim.
export async function withRollback<T>(client: MssClient, links: Link[], save: () => Promise<T>) {
  try {
    return await save();
  } catch (error) {
    const cleanup = await Promise.allSettled(
      links.map((a) => client.detachAttachment(a.attachmentId)),
    );
    if (cleanup.some((x) => x.status === 'rejected'))
      throw new MssError(502, 'ROLLBACK_FAILED', 'Attachment cleanup needs reconciliation');
    throw error;
  }
}
