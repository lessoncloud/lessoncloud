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
export async function activeUrl(
  client: MssClient,
  sceneId: string,
  link: Link,
  method: 'GET' | 'HEAD' = 'GET',
  ttl: 300 | 900 = 300,
) {
  const links = await client.listSceneAttachments(sceneId);
  if (
    !links.some(
      (a) =>
        !a.detachedAt &&
        a.kind === link.kind &&
        a.id === link.attachmentId &&
        a.modelId === link.modelId,
    )
  )
    throw new NotFoundError('Model attachment');
  return client.readUrl(link.modelId, ttl, method);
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
      signal: AbortSignal.timeout(60000),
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
    throw e;
  }
}

export async function finish(
  client: MssClient,
  id: string,
  sleep: (ms: number) => Promise<void> = delay,
) {
  let result;
  try {
    result = await client.finalizeUpload(id);
  } catch (error) {
    if (error instanceof MssError) {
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
  for (let i = 0; i < 6 && !('model' in result && 'attachment' in result); i++) {
    await sleep(Math.min(2000 * 2 ** i, 8000));
    result = await poll(client, id);
  }
  if (!('model' in result && 'attachment' in result))
    throw new ConflictError(
      'Verification still in progress. Check again shortly.',
      'MSS_VERIFYING',
    );
  return result;
}

export async function uploadBytes(
  client: MssClient,
  input: Omit<Upload, 'sha256' | 'bytes'>,
  data: Buffer,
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
  for (const part of parts) {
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
        signal: AbortSignal.timeout(30000),
      }).catch(() => null);
      if (res?.ok) break;
      if (attempt) throw new MssError(502, 'PART_FAILED', 'MSS upload failed');
    }
  }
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
