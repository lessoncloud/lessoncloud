import { importModelPath, modelLabPath, sceneBuilderPath, experienceGalleryPath } from '../../../../lib/studio-paths';
import { modelClient, importModel } from '../learning-agent/model-storage';
import { requirePrivateAuthor } from '../learning-hub/access';
import { savePrivateLibraryModel } from '../learning-agent/library';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { sketchfabModelId, type SketchfabModel } from '@lessoncloud/types';
import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { issueSketchfabProof } from '../../lib/sketchfab-proof';
import { recordSketchfabDownload } from '../../lib/sketchfab-downloads';
import { AppError, ForbiddenError, ValidationError, ConflictError } from '../../lib/errors';
import { oneAtATime } from '../../lib/one-at-a-time';
import { sketchfabArchiveToGlb } from './sketchfab-archive';

/** One model is downloaded, converted and stored at a time, for everyone. */
const modelTurn = oneAtATime();

const PATH = '/api/v1/tools/sketchfab';
const SESSION = 'void_sketchfab';
const STATE = 'void_sketchfab_state';
const tokenSchema = z.object({
  access_token: z.string().min(1).max(1500),
  expires_in: z.number().positive().max(31_536_000),
});
const STATE_PREFIX = 'lc.';
const sessionSchema = z.object({ actor: z.string(), token: z.string(), expires: z.number() });
/** Pages the Sketchfab sign-in may return to. */
const RETURN_PAGES = [
  experienceGalleryPath,
  modelLabPath,
  importModelPath,
  sceneBuilderPath,
  '/workspace/settings',
] as const;
const stateSchema = z.object({
  actor: z.string(),
  expires: z.number(),
  nonce: z.string(),
  returnTo: z.enum(RETURN_PAGES).optional(),
});

/** Authenticated encryption; purpose separation prevents a state cookie becoming a token. */
export function sealedCookie(secret: string, purpose: string) {
  const key = createHash('sha256').update(`void-space:sketchfab:${purpose}:${secret}`).digest();
  return {
    seal(value: unknown) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const bytes = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64url');
    },
    open(value: string | undefined): unknown {
      if (!value || value.length > 4096) return null;
      try {
        const bytes = Buffer.from(value, 'base64url');
        const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
        decipher.setAuthTag(bytes.subarray(12, 28));
        return JSON.parse(
          Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString(),
        );
      } catch {
        return null;
      }
    },
  };
}

export function sketchfabModel(raw: unknown): SketchfabModel {
  const data = z
    .object({
      uid: z.string().regex(/^[a-f0-9]{32}$/),
      name: z.string().max(500),
      user: z
        .object({ displayName: z.string().optional(), username: z.string().optional() })
        .optional(),
      license: z.object({ label: z.string().optional() }).nullish(),
      isDownloadable: z.boolean().optional(),
      tags: z
        .array(z.object({ slug: z.string().optional(), name: z.string().optional() }))
        .optional(),
      thumbnails: z
        .object({
          images: z.array(z.object({ url: z.string().url(), width: z.number().optional() })),
        })
        .optional(),
    })
    .parse(raw);
  const thumbnails = (data.thumbnails?.images ?? [])
    .filter((image) => new URL(image.url).protocol === 'https:')
    .sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const thumbnail =
    (thumbnails.find((image) => (image.width ?? 0) >= 640) ?? thumbnails.at(-1))?.url ?? null;
  return {
    uid: data.uid,
    name: data.name,
    author: data.user?.displayName ?? data.user?.username ?? 'Sketchfab author',
    license: data.license?.label ?? 'See model page for license',
    downloadable: data.isDownloadable === true,
    aiUseAllowed:
      !!data.tags &&
      !data.tags.some((tag) =>
        [tag.slug, tag.name].some(
          (value) => value?.replace(/[-_\s]/g, '').toLowerCase() === 'noai',
        ),
      ),
    url: `https://sketchfab.com/3d-models/${data.uid}`,
    thumbnail,
  };
}

export async function sketchfabRoutes(
  app: ApiApp,
  { env, fetchImpl = fetch }: { env: ApiEnv; fetchImpl?: typeof fetch },
) {
  const credentials = sealedCookie(env.JWT_REFRESH_SECRET, 'credentials');
  const states = sealedCookie(env.JWT_REFRESH_SECRET, 'state');
  const cookie = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.COOKIE_SECURE,
    path: PATH,
  };
  const configured = Boolean(
    env.SKETCHFAB_CLIENT_ID &&
      env.SKETCHFAB_CLIENT_SECRET &&
      env.SKETCHFAB_REDIRECT_URI &&
      env.SKETCHFAB_WEB_ORIGIN,
  );
  for (const setting of [env.SKETCHFAB_WEB_ORIGIN, env.SKETCHFAB_REDIRECT_URI]) {
    if (!setting) continue;
    const url = new URL(setting);
    if (
      url.username ||
      url.password ||
      (url.protocol !== 'https:' &&
        !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))
    )
      throw new Error('Sketchfab URLs must use HTTPS or local development HTTP');
  }
  if (env.SKETCHFAB_WEB_ORIGIN) {
    const url = new URL(env.SKETCHFAB_WEB_ORIGIN);
    if (url.pathname !== '/' || url.search || url.hash || url.username || url.password)
      throw new Error('SKETCHFAB_WEB_ORIGIN must be an origin');
  }
  async function provider(path: string, token?: string) {
    const response = await fetchImpl(`https://api.sketchfab.com/v3/${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok)
      throw new ConflictError(
        response.status === 429
          ? 'Sketchfab is busy. Try again later.'
          : 'Sketchfab could not provide this model. Check its visibility and your account permissions.',
        'SKETCHFAB_UNAVAILABLE',
      );
    // Metadata only; never proxy arbitrary provider text into AI or the interface.
    if (!response.body) throw new ConflictError('Sketchfab returned no model data');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 2_000_000) throw new ValidationError('Sketchfab response is too large');
        chunks.push(part.value);
      }
    } finally {
      await reader.cancel();
    }
    return JSON.parse(Buffer.concat(chunks).toString()) as unknown;
  }
  function userToken(actor: string, value: string | undefined): string | undefined {
    const parsed = sessionSchema.safeParse(credentials.open(value));
    return parsed.success && parsed.data.actor === actor && parsed.data.expires > Date.now()
      ? parsed.data.token
      : undefined;
  }
  const auth = { preHandler: app.authenticate };
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('Cache-Control', 'no-store');
    return payload;
  });
  app.get('/tools/sketchfab/status', auth, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = `${request.principal!.tenantId}:${request.principal!.userId}`;
    return {
      configured,
      connected: Boolean(userToken(actor, request.cookies[SESSION])),
    };
  });
  app.post('/tools/sketchfab/connect', auth, async (request, reply) => {
    if (!configured)
      throw new ConflictError(
        'Sketchfab app registration is pending. Shared model links already work; OAuth downloads need administrator configuration.',
        'SKETCHFAB_NOT_CONFIGURED',
      );
    const { returnTo } = z
      .object({ returnTo: z.enum(RETURN_PAGES).optional() })
      .parse(request.body ?? {});
    // `lc.` marks LessonCloud's sign-ins, so a shared Sketchfab app's single return address
    // (3dplayground.in while our own approval is pending) can route them back here.
    const state = STATE_PREFIX + states.seal({
      actor: `${request.principal!.tenantId}:${request.principal!.userId}`,
      expires: Date.now() + 600_000,
      nonce: randomBytes(32).toString('hex'),
      ...(returnTo ? { returnTo } : {}),
    });
    reply.setCookie(STATE, state, { ...cookie, maxAge: 600 }).header('Cache-Control', 'no-store');
    const url = new URL('https://sketchfab.com/oauth2/authorize/');
    url.search = new URLSearchParams({
      response_type: 'code',
      scope: 'read',
      client_id: env.SKETCHFAB_CLIENT_ID!,
      redirect_uri: env.SKETCHFAB_REDIRECT_URI!,
      state,
    }).toString();
    return { url: url.toString() };
  });
  app.get('/tools/sketchfab/callback', auth, async (request, reply) => {
    reply.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer');
    const query = z
      .object({
        code: z.string().max(2000).optional(),
        state: z.string().max(4096).optional(),
        error: z.string().optional(),
      })
      .parse(request.query);
    const state = stateSchema.safeParse(
      query.state?.startsWith(STATE_PREFIX) ? states.open(query.state.slice(STATE_PREFIX.length)) : null,
    );
    const actor = `${request.principal!.tenantId}:${request.principal!.userId}`;
    reply.clearCookie(STATE, cookie);
    if (
      !configured ||
      !query.state ||
      query.state !== request.cookies[STATE] ||
      !state.success ||
      state.data.actor !== actor ||
      state.data.expires <= Date.now()
    )
      throw new ForbiddenError('Sketchfab connection expired. Start again from Models.');
    const destination = new URL(
      state.data.returnTo ?? experienceGalleryPath,
      env.SKETCHFAB_WEB_ORIGIN!,
    );
    if (query.error || !query.code) {
      destination.searchParams.set('sketchfab', 'cancelled');
      return reply.redirect(destination.toString(), 302);
    }
    const response = await fetchImpl('https://sketchfab.com/oauth2/token/', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: query.code,
        client_id: env.SKETCHFAB_CLIENT_ID!,
        client_secret: env.SKETCHFAB_CLIENT_SECRET!,
        redirect_uri: env.SKETCHFAB_REDIRECT_URI!,
      }),
    });
    if (!response.ok) {
      destination.searchParams.set('sketchfab', 'failed');
      return reply.redirect(destination.toString(), 302);
    }
    const token = tokenSchema.parse(await response.json());
    const ttl = Math.min(token.expires_in, 30 * 86400);
    reply.setCookie(
      SESSION,
      credentials.seal({ actor, token: token.access_token, expires: Date.now() + ttl * 1000 }),
      { ...cookie, maxAge: ttl },
    );
    return reply.redirect(destination.toString(), 302);
  });
  app.post('/tools/sketchfab/disconnect', auth, async (_request, reply) => {
    reply.clearCookie(SESSION, cookie);
    return { disconnected: true };
  });
  app.get('/tools/sketchfab/models/:uid', auth, async (request) => {
    const uid = sketchfabModelId((request.params as { uid: string }).uid);
    if (!uid) throw new ValidationError('Use a full Sketchfab model link or 32-character model ID');
    return { model: sketchfabModel(await provider(`models/${uid}`)) };
  });
  app.get('/tools/sketchfab/find', auth, async (request) => {
    const { q } = z.object({ q: z.string().trim().min(1).max(120) }).parse(request.query);
    const params = new URLSearchParams({ type: 'models', q, count: '12', downloadable: 'true' });
    const result = z
      .object({ results: z.array(z.unknown()).max(48) })
      .parse(await provider(`search?${params}`));
    const client = modelClient(env);
    // Match platform hits to the provider's current public attribution and download flags.
    const available = new Set<string>();
    if (client) {
      requirePrivateAuthor(request.principal!);
      const platform = await client.listModels({ q: q.slice(0, 100), limit: 48 }).catch(() => null);
      for (const item of platform?.items ?? [])
        for (const uid of item.sketchfabUids) available.add(uid);
    }
    return {
      models: result.results
        .flatMap((raw) => {
          try {
            return [sketchfabModel(raw)];
          } catch {
            return [];
          }
        })
        .sort((a, b) => Number(available.has(b.uid)) - Number(available.has(a.uid))),
    };
  });
  // Fetch one byte range of the signed Sketchfab file, retrying a stalled or failed request.
  async function fetchRange(url: URL, from: number, to: number) {
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await fetchImpl(url, {
          headers: { Range: `bytes=${from}-${to}` },
          redirect: 'error',
          signal: AbortSignal.timeout(60_000),
        });
        if (response.status !== 206) throw new Error(`Range request returned ${response.status}`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length !== to - from + 1) throw new Error('Short range response');
        return bytes;
      } catch (error) {
        if (attempt >= 2) throw error;
      }
    }
  }
  /**
   * Sketchfab serves downloads from one US bucket; far from it, a single connection is slow.
   * A known-size file is fetched as several byte ranges at once, which uses the full line.
   */
  async function fetchArchive(url: URL, size: number | undefined, onBytes: (bytes: number) => void) {
    const piece = 4 * 1024 * 1024;
    if (size && size > piece) {
      const ranges = Array.from({ length: Math.ceil(size / piece) }, (_, i) => [
        i * piece,
        Math.min(size, (i + 1) * piece) - 1,
      ]);
      const whole = Buffer.allocUnsafe(size);
      let received = 0,
        next = 0;
      try {
        await Promise.all(
          Array.from({ length: Math.min(8, ranges.length) }, async () => {
            while (next < ranges.length) {
              const index = next++;
              const [from, to] = ranges[index]!;
              const bytes = await fetchRange(url, from!, to!);
              whole.set(bytes, from!);
              received += bytes.length;
              onBytes(received);
            }
          }),
        );
        return whole;
      } catch {
        // The host refused byte ranges: fall back to one connection.
      }
    }
    const response = await fetchImpl(url, { redirect: 'error' });
    if (!response.ok || !response.body)
      throw new ConflictError('Sketchfab download expired. Try the download again.');
    const chunks: Uint8Array[] = [];
    let received = 0;
    const reader = response.body.getReader();
    try {
      while (true) {
        // A connection that stops sending for a minute has stalled.
        let timer: ReturnType<typeof setTimeout> | undefined;
        const next = await Promise.race([
          reader.read(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () =>
                reject(
                  new ConflictError(
                    'The download from Sketchfab stalled. Try again.',
                    'SKETCHFAB_TIMEOUT',
                  ),
                ),
              60_000,
            );
          }),
        ]).finally(() => clearTimeout(timer));
        if (next.done) break;
        received += next.value.byteLength;
        if (received > 200 * 1024 * 1024)
          throw new ValidationError('Model exceeds the 200 MB download limit');
        chunks.push(next.value);
        onBytes(received);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    return Buffer.concat(chunks);
  }
  async function downloadModel(
    uid: string,
    token: string,
    onProgress: (fraction: number) => void = () => {},
  ): Promise<{ glb: Buffer; model: SketchfabModel }> {
    const model = sketchfabModel(await provider(`models/${uid}`, token));
    if (!model.downloadable)
      throw new ForbiddenError(
        'This author has not enabled downloads. You can still view the shared model.',
      );
    const archives = z
      .record(
        z
          .object({ url: z.string().url(), size: z.number().int().positive().optional() })
          .passthrough(),
      )
      .parse(await provider(`models/${uid}/download`, token));
    // Both forms convert to the same GLB; fetch whichever is smaller.
    const archive = [archives.glb, archives.gltf]
      .filter((a) => a !== undefined)
      .sort((a, b) => (a!.size ?? Infinity) - (b!.size ?? Infinity))[0];
    if (!archive) throw new ConflictError('No editable glTF download is available for this model');
    if (archive.size && archive.size > 200 * 1024 * 1024)
      throw new ValidationError('Model exceeds the 200 MB download limit');
    // Return neither signed URLs nor bearer credentials to the client. Fetch only the documented media host.
    const url = new URL(archive.url);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      !['sketchfab-prod-media.s3.amazonaws.com', 'media.sketchfab.com'].includes(url.hostname)
    )
      throw new ValidationError('Sketchfab returned an unsupported download host');
    const bytes = await fetchArchive(url, archive.size, (received) =>
      onProgress(archive.size ? Math.min(1, received / archive.size) : 0),
    );
    let glb: Buffer;
    try {
      glb = sketchfabArchiveToGlb(bytes);
    } catch {
      throw new ValidationError(
        'The model archive could not be converted safely. Download it from the original model page and import its glTF files manually.',
      );
    }
    return { glb, model };
  }
  /**
   * Saves a Sketchfab model to the user's private library entirely on the server, as the
   * 3D Playground does: reuse MSS's copy when it has one, otherwise download, convert, check
   * and store it in MSS. The browser never carries the file. With `Accept: application/x-ndjson`
   * the response streams `{ stage, fraction }` lines and ends with `{ status, result }`.
   */
  app.post(
    '/tools/sketchfab/models/:uid/import',
    { preHandler: app.authenticate, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const principal = request.principal!;
      requirePrivateAuthor(principal);
      const uid = sketchfabModelId((request.params as { uid: string }).uid);
      if (!uid) throw new ValidationError('Invalid Sketchfab model');
      const token = userToken(
        `${principal.tenantId}:${principal.userId}`,
        request.cookies[SESSION],
      );
      type Stage = 'fetching' | 'receiving' | 'uploading' | 'finishing';
      const run = async (progress: (stage: Stage, fraction: number) => void) => {
        progress('fetching', 0);
        const model = sketchfabModel(await provider(`models/${uid}`, token ?? undefined));
        const provenance = {
          provider: 'sketchfab',
          uid,
          url: model.url,
          author: model.author,
          thumbnail: model.thumbnail,
          license: model.license,
          aiUseAllowed: model.aiUseAllowed,
        };
        // Downloading needs the user's own Sketchfab login; reusing MSS's copy does not.
        let endTurn: (() => void) | undefined;
        const fetchGlb = async () => {
          if (!token)
            throw new ConflictError(
              'Connect your Sketchfab account in Settings first.',
              'SKETCHFAB_CONNECT_REQUIRED',
            );
          // Waiting says so now and then: a connection that stays silent for minutes is closed.
          const waiting = setInterval(() => progress('fetching', 0), 20_000);
          endTurn = await modelTurn().finally(() => clearInterval(waiting));
          const { glb } = await downloadModel(uid, token, (fraction) =>
            progress('receiving', fraction),
          );
          return glb;
        };
        const client = modelClient(env);
        // The turn lasts until the model is stored, because its bytes stay in memory until then.
        try {
          return client
            ? await importModel(principal, client, model.name + '.glb', fetchGlb, provenance, (stage, f) =>
                progress(stage === 'saving' ? 'uploading' : 'finishing', f),
              )
            : await savePrivateLibraryModel(principal, env, await fetchGlb(), model.name + '.glb', provenance);
        } finally {
          endTurn?.();
        }
      };
      if (request.headers.accept !== 'application/x-ndjson')
        return reply.code(201).send({ model: await run(() => {}) });
      const encoder = new TextEncoder();
      let closed = false;
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const send = (line: object) => {
            if (!closed) controller.enqueue(encoder.encode(JSON.stringify(line) + '\n'));
          };
          let last = '';
          try {
            const model = await run((stage, fraction) => {
              const key = `${stage}:${Math.floor(fraction * 100)}`;
              if (key === last && stage !== 'fetching') return;
              last = key;
              send({ stage, fraction });
            });
            send({ status: 201, result: { model } });
          } catch (error) {
            const known = error instanceof AppError && error.expose;
            if (!known) request.log.error({ err: error }, 'sketchfab import failed');
            send({
              status: known ? error.statusCode : 500,
              result: {
                error: known ? error.message : 'The model could not be saved. Try again.',
                code: known ? error.code : 'INTERNAL',
              },
            });
          } finally {
            if (!closed) controller.close();
          }
        },
        cancel() {
          closed = true;
        },
      });
      reply
        .header('Cache-Control', 'no-store')
        .header('X-Accel-Buffering', 'no')
        .type('application/x-ndjson');
      return reply.send(stream);
    },
  );
  // The downloading end user, not a site-wide API token, must authorize every download.
  app.get(
    '/tools/sketchfab/models/:uid/download',
    { preHandler: app.authenticate },
    async (request, reply) => {
      // Asset uploaders, and teachers saving a model to their private library from the lesson
      // wizard (the browser then uploads it to MSS, as the 3D Playground does).
      if (!request.principal!.permissions.includes('asset:upload-own'))
        requirePrivateAuthor(request.principal!);
      const uid = sketchfabModelId((request.params as { uid: string }).uid);
      if (!uid) throw new ValidationError('Invalid Sketchfab model');
      const token = userToken(
        `${request.principal!.tenantId}:${request.principal!.userId}`,
        request.cookies[SESSION],
      );
      if (!token)
        throw new ConflictError(
          'Connect your Sketchfab account in Models before downloading.',
          'SKETCHFAB_CONNECT_REQUIRED',
        );
      const { glb, model } = await downloadModel(uid, token);
      const item = {
        uid,
        sha256: createHash('sha256').update(glb).digest('hex'),
        name: model.name,
        url: model.url,
        author: model.author,
        license: model.license,
        thumbnail: model.thumbnail,
        aiUseAllowed: model.aiUseAllowed ?? false,
      };
      // Save the Sketchfab ID with the file's fingerprint now, so when this user uploads the
      // file to their library it is stored under its Sketchfab ID and listed in 3D Experiences.
      await recordSketchfabDownload(request.principal!, item);
      // Also hand the browser a signed copy, which spares the upload a database lookup.
      const proof = issueSketchfabProof(env.JWT_REFRESH_SECRET, {
        user: `${request.principal!.tenantId}:${request.principal!.userId}`,
        ...item,
      });
      reply
        .header('X-Sketchfab-Proof', proof)
        .header('Cache-Control', 'no-store')
        .header('Content-Disposition', `attachment; filename="sketchfab-${uid}.glb"`);
      return reply.type('model/gltf-binary').send(glb);
    },
  );
}
