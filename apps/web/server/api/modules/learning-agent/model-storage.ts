import { randomUUID } from 'node:crypto';
import { withTenant, type Prisma } from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';
import { z } from 'zod';
import type { ApiEnv } from '../../env';
import type { ApiApp, ApiReply } from '../../lib/router';
import { ConflictError, NotFoundError, ValidationError } from '../../lib/errors';
import { MssClient, mssConfig, type Link } from '../../lib/mss';
import {
  activeUrl,
  completedLink,
  download,
  digest,
  finish,
  lookup,
  publicPart,
  readGlbHead,
  savedLink,
  uploadBytes,
  withRollback,
} from '../../lib/mss-transfer';
import { requirePrivateAuthor } from '../learning-hub/access';
import { inspectPrivateModel, maxBytes, modelTitle } from './model-inspection';

const mime = 'model/gltf-binary';
const thumbnailLimit = 5 * 1024 * 1024;
type Principal = AuthPrincipal;
type Source = { id: string; metadata: Prisma.JsonValue | null };
type Provenance = {
  provider: string;
  uid: string;
  url: string;
  author: string;
  license: string;
  thumbnail?: string | null;
  aiUseAllowed?: boolean;
  /** The model's name on Sketchfab, used as its display name in MSS. */
  name?: string;
};
export function modelClient(env: ApiEnv) {
  const config = mssConfig(env);
  return config ? new MssClient(config) : null;
}
function required(env: ApiEnv) {
  const c = modelClient(env);
  if (!c) throw new ConflictError('Model storage is unavailable.');
  return c;
}
export function sourceLink(source: Source, kind: 'glb' | 'thumbnail' = 'glb') {
  const meta = source.metadata as Record<string, unknown> | null;
  const value = savedLink.safeParse(meta?.[kind === 'glb' ? 'mss' : 'thumbnailLink']);
  if (!value.success || value.data.kind !== kind) throw new NotFoundError('Model attachment');
  return value.data;
}
export async function redirectModel(
  env: ApiEnv,
  source: Source,
  reply: ApiReply,
  method: string,
  kind: 'glb' | 'thumbnail' = 'glb',
) {
  const url = await activeUrl(
    required(env),
    source.id,
    sourceLink(source, kind),
    method === 'HEAD' ? 'HEAD' : 'GET',
  );
  return reply
    .header('Cache-Control', 'private, no-store')
    .header('Referrer-Policy', 'no-referrer')
    .redirect(url);
}

function scope(p: Principal) {
  return { tenantId: p.tenantId, ownerId: p.userId, mime };
}
function validateSize(size: number) {
  if (!Number.isSafeInteger(size) || size < 1 || size > maxBytes)
    throw new ValidationError('GLB must be at most 200 MB.');
}
/**
 * The teacher's existing library copy of a Sketchfab model. Each Sketchfab model is kept once per
 * teacher: picking it again reuses that copy instead of adding another row.
 */
async function existingCopy(p: Principal, provenance?: Provenance, sha256?: string) {
  const uid = provenance?.uid?.toLowerCase();
  if (!uid && !sha256) return null;
  const own = await withTenant(p.tenantId, (db) =>
    db.learningSource.findMany({
      where: { ...scope(p), status: 'ready', storagePath: 'mss:glb' },
      select: { id: true, title: true, status: true, metadata: true },
      orderBy: { createdAt: 'asc' },
    }),
  );
  return (
    (uid
      ? own.find(
          (m) =>
            String(
              (m.metadata as { provenance?: { uid?: unknown } } | null)?.provenance?.uid ?? '',
            ).toLowerCase() === uid,
        )
      : undefined) ??
    // The same file uploaded again (for example by the Scene Builder) reuses the stored copy.
    (sha256
      ? own.find((m) => (m.metadata as { sha256?: unknown } | null)?.sha256 === sha256)
      : undefined) ??
    null
  );
}
async function reserve(p: Principal, id: string, title: string, size: number) {
  // The private library has no model-count or total-size limit; each model is capped at 200 MiB.
  validateSize(size);
  await withTenant(p.tenantId, (db) =>
    db.learningSource.create({
      data: {
        ...scope(p),
        id,
        title,
        status: 'uploading',
        storagePath: 'mss:glb',
        metadata: { size },
        passages: [],
      },
    }),
  );
}
async function discard(p: Principal, id: string) {
  await withTenant(p.tenantId, (db) =>
    db.learningSource.deleteMany({
      where: { ...scope(p), id, status: { in: ['uploading', 'verifying'] } },
    }),
  );
}
async function commit(p: Principal, id: string, metadata: Record<string, unknown>) {
  const result = await withTenant(p.tenantId, (db) =>
    db.learningSource.updateMany({
      where: { ...scope(p), id, status: { in: ['uploading', 'verifying'] } },
      data: { status: 'ready', metadata: metadata as Prisma.InputJsonValue },
    }),
  );
  if (result.count !== 1) throw new ConflictError('Model upload changed.');
}

async function thumbnail(
  client: MssClient,
  ownerId: string,
  sceneId: string,
  provenance: Provenance,
) {
  const found = await lookup(client, provenance.uid, 'thumbnail');
  if (found) {
    if (
      found.kind !== 'thumbnail' ||
      found.bytes > thumbnailLimit ||
      !/^image\/(jpeg|png|webp)$/.test(found.contentType)
    )
      return;
    const a = await client.attach({ ownerId, sceneId, kind: 'thumbnail', modelId: found.id });
    return { attachmentId: a.id, modelId: found.id, kind: 'thumbnail' as const };
  }
  if (!provenance.thumbnail) return;
  const u = new URL(provenance.thumbnail);
  if (u.protocol !== 'https:' || !u.hostname.endsWith('.sketchfab.com')) return;
  const res = await fetch(u, {
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
  });
  const contentType = res.headers.get('content-type')?.split(';')[0] ?? '';
  const length = Number(res.headers.get('content-length'));
  if (
    !res.ok ||
    !res.body ||
    !/^image\/(jpeg|png|webp)$/.test(contentType) ||
    length > thumbnailLimit
  )
    return;
  const reader = res.body.getReader(),
    chunks: Buffer[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > thumbnailLimit) return;
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel();
  }
  if (!total) return;
  return uploadBytes(
    client,
    {
      ownerId,
      sceneId,
      kind: 'thumbnail',
      contentType,
      maxBytes: thumbnailLimit,
      sketchfabUid: provenance.uid,
    },
    Buffer.concat(chunks),
  );
}

export async function importModel(
  p: Principal,
  client: MssClient,
  filename: string,
  convert: () => Promise<Buffer>,
  provenance?: Provenance,
  progress: (stage: 'saving' | 'finishing', fraction: number) => void = () => {},
) {
  requirePrivateAuthor(p);
  const kept = await existingCopy(p, provenance);
  if (kept) return kept;
  const sceneId = randomUUID(),
    ownerId = p.userId,
    title = modelTitle(filename);
  const sf = provenance?.provider === 'sketchfab' ? provenance : undefined;
  const cached = sf ? await lookup(client, sf.uid, 'glb') : null;
  if (cached && (cached.kind !== 'glb' || cached.contentType !== mime))
    throw new ValidationError('Invalid cached GLB');
  const bytes = cached ? null : await convert();
  const size = cached ? cached.bytes : bytes!.length;
  validateSize(size);
  const inspected = bytes ? inspectPrivateModel(bytes) : undefined;
  await reserve(p, sceneId, title, size);
  const links: Link[] = [];
  try {
    return await withRollback(client, links, async () => {
      const mss: Link = cached
        ? {
            kind: 'glb',
            modelId: cached.id,
            attachmentId: (
              await client.attach({ ownerId, sceneId, kind: 'glb', modelId: cached.id })
            ).id,
          }
        : await uploadBytes(
            client,
            {
              ownerId,
              sceneId,
              kind: 'glb',
              contentType: mime,
              maxBytes,
              ...(sf ? { sketchfabUid: sf.uid, displayName: title } : {}),
            },
            bytes!,
            (fraction) => progress('saving', fraction),
          );
      links.push(mss);
      progress('finishing', 0);
      // A fresh file was checked in memory above. MSS's copy needs only its header and JSON,
      // a few KB, never the whole file again.
      const geometry =
        inspected ??
        inspectPrivateModel(
          (await readGlbHead(client, sceneId, mss, size)) ??
            (await download(client, sceneId, mss, size, cached!.sha256)),
          size,
        );
      const thumbnailLink = sf
        ? await thumbnail(client, ownerId, sceneId, sf).catch(() => undefined)
        : undefined;
      if (thumbnailLink) links.push(thumbnailLink);
      const metadata = {
        ...geometry,
        sha256: cached?.sha256 ?? digest(bytes!),
        size,
        revision: 0,
        mss,
        ...(thumbnailLink ? { thumbnailLink } : {}),
        ...(provenance ? { provenance: { ...provenance, thumbnail: null } } : {}),
      };
      await commit(p, sceneId, metadata);
      return {
        id: sceneId,
        title,
        status: 'ready',
        metadata: metadata as unknown as Prisma.JsonValue,
      };
    });
  } catch (error) {
    await discard(p, sceneId);
    throw error;
  }
}

const pending = z.object({
  size: z.number().int().positive().max(maxBytes),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  uploadId: z.string().uuid(),
  partCount: z.number().int().positive(),
  provenance: z
    .object({
      provider: z.string(),
      uid: z.string(),
      url: z.string(),
      author: z.string(),
      license: z.string(),
      thumbnail: z.string().nullable().optional(),
      aiUseAllowed: z.boolean().optional(),
      name: z.string().optional(),
    })
    .optional(),
});
async function verified(
  p: Principal,
  client: MssClient,
  id: string,
  title: string,
  link: Link,
  size: number,
  sha: string,
  provenance?: Provenance,
  /** The SHA-256 MSS reports for the stored file, which it checked when the upload finished. */
  storedSha?: string,
) {
  return withRollback(client, [link], async () => {
    // When MSS has already confirmed the file's fingerprint, read only its header and JSON to
    // inspect it, instead of downloading the whole model again.
    const head =
      storedSha === sha
        ? await readGlbHead(client, id, link, size).catch(() => null)
        : null;
    const data = head ?? (await download(client, id, link, size, sha));
    // A Sketchfab model also gets its preview picture, as the server-side import does.
    const thumbnailLink = provenance
      ? await thumbnail(client, p.userId, id, provenance).catch(() => undefined)
      : undefined;
    const metadata = {
      ...inspectPrivateModel(data, size),
      size,
      sha256: sha,
      revision: 0,
      mss: link,
      ...(thumbnailLink ? { thumbnailLink } : {}),
      ...(provenance ? { provenance: { ...provenance, thumbnail: null } } : {}),
    };
    await commit(p, id, metadata);
    return { model: { id, title, status: 'ready', metadata } };
  });
}

export async function startUpload(
  p: Principal,
  client: MssClient,
  input: { fileName: string; sizeBytes: number; sha256: string },
  provenance?: Provenance,
) {
  requirePrivateAuthor(p);
  const kept = await existingCopy(p, provenance, input.sha256);
  // Same shape as a finished upload, so the browser gets the reused model back.
  if (kept) return { backend: 'mss' as const, result: { model: kept } };
  const sourceId = randomUUID(),
    title = modelTitle(input.fileName),
    size = input.sizeBytes;
  await reserve(p, sourceId, title, size);
  try {
    const upload = await client.createUpload({
      ownerId: p.userId,
      sceneId: sourceId,
      kind: 'glb',
      contentType: mime,
      sha256: input.sha256,
      bytes: size,
      maxBytes,
      // A Sketchfab model keeps its Sketchfab ID, which lists it among the 3D Experiences.
      ...(provenance ? { sketchfabUid: provenance.uid, displayName: provenance.name ?? title } : {}),
    });
    if (upload.status === 'exists') {
      const result = await verified(
        p,
        client,
        sourceId,
        title,
        completedLink(upload, 'glb'),
        size,
        input.sha256,
        provenance,
        upload.model.sha256,
      );
      return { backend: 'mss', result };
    }
    const { partSize, parts, uploadId } = upload;
    if (
      !Number.isSafeInteger(partSize) ||
      partSize < 1 ||
      Math.ceil(size / partSize) !== parts.length ||
      parts.some((part, i) => part.partNumber !== i + 1)
    )
      throw new ValidationError('Invalid upload layout.');
    const metadata = pending.parse({
      size,
      sha256: input.sha256,
      uploadId,
      partCount: parts.length,
      ...(provenance ? { provenance } : {}),
    });
    await withTenant(p.tenantId, (db) =>
      db.learningSource.update({ where: { id: sourceId }, data: { metadata } }),
    );
    return { backend: 'mss', sourceId, partSize, parts: parts.map(publicPart) };
  } catch (error) {
    await discard(p, sourceId);
    throw error;
  }
}

const params = z.object({ id: z.string().uuid() });
async function owned(p: Principal, id: string, status = 'ready') {
  requirePrivateAuthor(p);
  const source = await withTenant(p.tenantId, (db) =>
    db.learningSource.findFirst({ where: { ...scope(p), id, status, storagePath: 'mss:glb' } }),
  );
  if (!source) throw new NotFoundError('Private model');
  return source;
}
export function mssRoutes(app: ApiApp, env: ApiEnv) {
  const auth = { preHandler: app.authenticate };
  app.post('/learning/library/:id/part', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = params.parse(request.params);
    const source = await owned(p, id, 'uploading');
    if (source.createdAt.getTime() < Date.now() - 24 * 3600000)
      throw new ConflictError('Upload expired. Start a fresh upload.');
    const meta = pending.parse(source.metadata);
    const { partNumber } = z
      .object({ partNumber: z.number().int().positive().max(meta.partCount) })
      .parse(request.body);
    reply.header('Cache-Control', 'private, no-store');
    const part = await required(env).refreshPartUrl(meta.uploadId, partNumber);
    if (part.partNumber !== partNumber) throw new ValidationError('Incorrect upload part');
    return publicPart(part);
  });
  app.post('/learning/library/:id/finish', auth, async (request) => {
    const p = request.principal!,
      { id } = params.parse(request.params),
      client = required(env);
    const source = await owned(p, id, 'uploading');
    if (source.createdAt.getTime() < Date.now() - 24 * 3600000)
      throw new ConflictError('Upload expired. Start a fresh upload.');
    const meta = pending.parse(source.metadata);
    const lock = await withTenant(p.tenantId, (db) =>
      db.learningSource.updateMany({
        where: { ...scope(p), id, status: 'uploading' },
        data: { status: 'verifying' },
      }),
    );
    if (!lock.count) throw new ConflictError('Upload already being verified.');
    try {
      const done = await finish(client, meta.uploadId);
      return await verified(
        p,
        client,
        id,
        source.title,
        completedLink(done, 'glb'),
        meta.size,
        meta.sha256,
        meta.provenance,
        done.model.sha256,
      );
    } catch (error) {
      if (
        error instanceof ConflictError &&
        ['MSS_VERIFYING', 'MSS_INCOMPLETE'].includes(error.code)
      )
        await withTenant(p.tenantId, (db) =>
          db.learningSource.updateMany({
            where: { ...scope(p), id, status: 'verifying' },
            data: { status: 'uploading' },
          }),
        );
      else await discard(p, id);
      throw error;
    }
  });
  app.get('/learning/library/storage/usage', auth, async (request) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const rows = await withTenant(p.tenantId, (db) =>
      db.learningSource.findMany({
        where: { ...scope(p), status: 'ready' },
        select: { metadata: true, storagePath: true },
      }),
    );
    const legacy = rows.filter((r) => r.storagePath !== 'mss:glb' && r.storagePath !== 'scene:json');
    const usage = await required(env).ownerUsage(p.userId);
    return {
      logicalBytes:
        usage.logicalBytes +
        legacy.reduce((sum, r) => sum + Number((r.metadata as { size?: number })?.size ?? 0), 0),
      count: usage.count + legacy.length,
    };
  });
  app.post('/learning/library/:id/duplicate', auth, async (request) => {
    const p = request.principal!,
      { id } = params.parse(request.params),
      client = required(env);
    const source = await owned(p, id);
    const meta = source.metadata as Record<string, unknown>;
    const sceneId = randomUUID(),
      title = (source.title + ' (copy)').slice(0, 200);
    await reserve(p, sceneId, title, Number(meta.size));
    const links: Link[] = [];
    try {
      return await withRollback(client, links, async () => {
        const active = await client.listSceneAttachments(id);
        const copy = { ...meta };
        delete copy.thumbnailLink;
        delete copy.usdzLink;
        delete copy.viewsSourceId;
        for (const a of active.filter((x) => !x.detachedAt)) {
          const attached = await client.attach({
            ownerId: p.userId,
            sceneId,
            kind: a.kind,
            modelId: a.modelId,
          });
          const link = { kind: a.kind, modelId: a.modelId, attachmentId: attached.id };
          links.push(link);
          copy[a.kind === 'glb' ? 'mss' : a.kind + 'Link'] = link;
        }
        if (!links.some((l) => l.kind === 'glb')) throw new NotFoundError('Missing model');
        await commit(p, sceneId, copy);
        return { model: { id: sceneId, title } };
      });
    } catch (error) {
      await discard(p, sceneId);
      throw error;
    }
  });
  // Reuse another owned library model without trusting a caller-supplied MSS ID.
  app.post('/learning/library/:id/replace', auth, async (request) => {
    const p = request.principal!,
      { id } = params.parse(request.params),
      client = required(env);
    const { replacementId } = z
      .object({ replacementId: z.string().uuid() })
      .strict()
      .parse(request.body);
    if (id === replacementId) throw new ValidationError('Choose a different model');
    const target = await owned(p, id),
      replacement = await owned(p, replacementId);
    const original = target.metadata as Record<string, unknown>,
      next = replacement.metadata as Record<string, unknown>;
    validateSize(Number(next.size));
    const lock = await withTenant(p.tenantId, (db) =>
      db.learningSource.updateMany({
        where: {
          ...scope(p),
          id,
          status: 'ready',
          metadata: { equals: target.metadata as Prisma.InputJsonValue },
        },
        data: { status: 'replacing' },
      }),
    );
    if (!lock.count) throw new ConflictError('Model changed. Reload before replacing.');
    const save = async (metadata: Record<string, unknown>) => {
      const result = await withTenant(p.tenantId, (db) =>
        db.learningSource.updateMany({
          where: { ...scope(p), id, status: 'replacing' },
          data: { status: 'ready', metadata: metadata as Prisma.InputJsonValue },
        }),
      );
      if (!result.count) throw new ConflictError('Model changed during replacement');
    };
    const links: Link[] = [];
    let changed = false;
    let prior: Awaited<ReturnType<MssClient['listSceneAttachments']>> = [];
    try {
      prior = (await client.listSceneAttachments(id)).filter((a) => !a.detachedAt);
      const desired = (await client.listSceneAttachments(replacementId)).filter(
        (a) => !a.detachedAt,
      );
      if (
        !prior.some((a) => a.id === sourceLink(target).attachmentId && a.kind === 'glb') ||
        !desired.some((a) => a.id === sourceLink(replacement).attachmentId && a.kind === 'glb')
      )
        throw new ConflictError('Model links have changed');
      await withRollback(client, links, async () => {
        const copy = { ...next };
        delete copy.thumbnailLink;
        delete copy.usdzLink;
        delete copy.viewsSourceId;
        delete copy.annotationStudio;
        delete copy.studioRevision;
        changed = true;
        for (const a of desired) {
          const attached = await client.attach({
            ownerId: p.userId,
            sceneId: id,
            kind: a.kind,
            modelId: a.modelId,
          });
          const link = { kind: a.kind, modelId: a.modelId, attachmentId: attached.id };
          links.push(link);
          copy[a.kind === 'glb' ? 'mss' : a.kind + 'Link'] = link;
        }
        for (const old of prior)
          if (!desired.some((a) => a.kind === old.kind)) await client.detachAttachment(old.id);
        await save(copy);
      });
      return { replaced: true };
    } catch (error) {
      if (changed) {
        const active = await client.listSceneAttachments(id);
        for (const old of prior) {
          const restored =
            active.find((a) => !a.detachedAt && a.kind === old.kind && a.modelId === old.modelId) ??
            (await client.attach({
              ownerId: p.userId,
              sceneId: id,
              kind: old.kind,
              modelId: old.modelId,
            }));
          original[old.kind === 'glb' ? 'mss' : old.kind + 'Link'] = {
            kind: old.kind,
            modelId: old.modelId,
            attachmentId: restored.id,
          };
        }
      }
      await save(original);
      throw error;
    }
  });
  app.delete('/learning/library/:id', auth, async (request) => {
    const p = request.principal!,
      { id } = params.parse(request.params);
    requirePrivateAuthor(p);
    // A scene is only a description: deleting it leaves its models in the library.
    const scene = await withTenant(p.tenantId, (db) =>
      db.learningSource.deleteMany({ where: { ...scope(p), id, storagePath: 'scene:json' } }),
    );
    if (scene.count) return { removed: true };
    const client = required(env);
    // A lost detach response can be retried. The tombstone prevents reuse of this scene.
    const lock = await withTenant(p.tenantId, (db) =>
      db.learningSource.updateMany({
        where: { ...scope(p), id, storagePath: 'mss:glb', status: 'ready' },
        data: { status: 'detaching' },
      }),
    );
    if (!lock.count) await owned(p, id, 'detaching');
    await client.detachScene(id);
    await withTenant(p.tenantId, (db) =>
      db.learningSource.updateMany({
        where: { ...scope(p), id, status: 'detaching' },
        data: { status: 'detached' },
      }),
    );
    return { removed: true };
  });
}
