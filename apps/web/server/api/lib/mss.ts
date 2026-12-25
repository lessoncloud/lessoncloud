import { createHash, createHmac } from 'node:crypto';
import { z } from 'zod';

const optional = z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/\S/).optional());
export const mssEnvironment = z.object({
  MSS_ENABLED: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.enum(['true', 'false']).optional(),
  ),
  MODEL_STORAGE_URL: optional,
  MODEL_STORAGE_HMAC_SECRET: optional,
  MSS_BASE_URL: optional,
  MSS_HMAC_SECRET: optional,
  MSS_CF_ACCESS_CLIENT_ID: optional,
  MSS_CF_ACCESS_CLIENT_SECRET: optional,
});

type Config = {
  origin: string;
  secret: string;
  access?: { id: string; secret: string };
};

export function mssConfig(source: Record<string, unknown>): Config | undefined {
  const parsed = mssEnvironment.safeParse(source);
  if (!parsed.success) throw new Error('Invalid MSS environment variables');
  const {
    MSS_ENABLED: enabled,
    MSS_BASE_URL,
    MSS_HMAC_SECRET,
    MODEL_STORAGE_URL,
    MODEL_STORAGE_HMAC_SECRET,
    MSS_CF_ACCESS_CLIENT_ID: id,
    MSS_CF_ACCESS_CLIENT_SECRET: token,
  } = parsed.data;
  // Select the pair together. Never send one deployment's signature to another host.
  const canonical = !!(MSS_BASE_URL || MSS_HMAC_SECRET);
  const base = canonical ? MSS_BASE_URL : MODEL_STORAGE_URL;
  const secret = canonical ? MSS_HMAC_SECRET : MODEL_STORAGE_HMAC_SECRET;
  if (enabled === 'false' || (!enabled && !base && !secret && !id && !token)) return;
  if (!base || !secret) throw new Error('Set MSS_BASE_URL and MSS_HMAC_SECRET');
  if (!!id !== !!token) throw new Error('Set both MSS Cloudflare Access variables');
  const url = URL.canParse(base) ? new URL(base) : null;
  if (
    !url ||
    (base !== url.origin && base !== url.origin + '/') ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
  ) {
    throw new Error('MSS_BASE_URL must be an HTTPS origin or loopback HTTP origin');
  }
  return { origin: url.origin, secret, access: id && token ? { id, secret: token } : undefined };
}

export class MssError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'MssError';
    Object.defineProperty(this, 'details', { enumerable: false });
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH';
export function signedHeaders(
  secret: string,
  method: Method,
  path: string,
  timestamp: number,
  body = '',
) {
  const digest = createHash('sha256').update(body).digest('hex');
  return {
    'X-Timestamp': String(timestamp),
    'X-Content-SHA256': digest,
    'X-Signature': createHmac('sha256', secret)
      .update(method + path + timestamp + digest)
      .digest('hex'),
  };
}

export type Kind = 'glb' | 'usdz' | 'thumbnail';
export type Link = { modelId: string; attachmentId: string; kind: Kind };
type Attach = {
  ownerId: string;
  sceneId: string;
  modelId: string;
  kind: Kind;
  displayName?: string;
};
export type Upload = Omit<Attach, 'modelId'> & {
  bytes: number;
  maxBytes: number;
  sha256: string;
  contentType: string;
  sketchfabUid?: string;
  sketchfabUpdatedAt?: string;
};
export type Part = {
  partNumber: number;
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt?: string;
};
type Model = {
  id: string;
  kind: Kind;
  bytes: number;
  contentType: string;
  sha256: string;
  createdAt: string;
  displayName?: string | null;
};
type Listing = Model & {
  activeAttachments: number;
  sketchfabUids: string[];
  thumbnailModelId: string | null;
  annotationCount: number;
  annotationLanguages: string[];
};
type Page<T> = { items: T[]; nextCursor: string | null };
type Attachment = { id: string; kind: Kind; modelId: string; detachedAt?: string | null; createdAt?: string };
export type Completed = {
  /** MSS reports the stored file's SHA-256, which it checks when an upload is finalized. */
  model: { id: string; sha256?: string };
  attachment: { id: string };
  deduplicated?: boolean;
};
type Created =
  | ({ status: 'exists' } & Completed)
  | {
      status: 'upload_required';
      uploadId: string;
      parts: Part[];
      partSize: number;
      expiresAt: string;
    };
export type Progress = Completed | { status: 'verifying'; statusUrl?: string };
type Usage = {
  logicalBytes: number;
  count: number;
  byScene: { sceneId: string; kind: Kind; bytes: number }[];
};
type Point = { x: number; y: number; z: number };
type Translation = { title: string; body: string; audioUrl?: string; updatedAt?: string };
export type Pin = {
  id: string;
  label: string;
  orderIndex: number;
  position: Point;
  normal: Point;
  extra?: Record<string, unknown>;
  createdAt?: string;
  translations: Record<string, Translation>;
};
type Reason = 'edit' | 'ai-generate' | 'translate' | 'import' | 'migration';
type AnnotationSet = {
  modelId: string;
  version: number;
  sourceLanguage: string | null;
  reason: Reason | null;
  createdAt: string | null;
  contentSha256: string | null;
  annotations: Pin[];
};
type Version = {
  version: number;
  createdAt: string;
  reason: Reason;
  annotationCount: number;
  languages: string[];
  contentSha256: string;
};
const uuid = (id: string) => z.string().uuid().parse(id);
const hash = (value: string) =>
  z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .parse(value);
const count = (n: number, max = 100) => z.number().int().min(1).max(max).parse(n);
function languages(values: string[]) {
  return values.length
    ? '?languages=' +
        values
          .map((v) =>
            z
              .string()
              .regex(/^[a-z]{2,3}$/)
              .parse(v),
          )
          .join(',')
    : '';
}
export function capability(value: string) {
  const u = new URL(value);
  if (
    u.username ||
    u.password ||
    !(
      u.protocol === 'https:' ||
      (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
    )
  )
    throw new Error('Invalid MSS capability');
  return value;
}

export class MssClient {
  constructor(
    private readonly config: Config,
    private readonly transport: typeof fetch = fetch,
  ) {}

  async ready() {
    const response = await this.transport(this.config.origin + '/readyz', {
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });
    await response.body?.cancel();
    return response.status;
  }

  private async request(method: Method, path: string, payload?: unknown) {
    const { origin, secret, access } = this.config;
    const url = new URL(path, origin);
    if (url.origin !== origin || !path.startsWith('/v1/') || url.pathname + url.search !== path)
      throw new Error('Invalid MSS API path');
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    let response: Response;
    try {
      response = await this.transport(url, {
        method,
        body,
        cache: 'no-store',
        redirect: 'error',
        // MSS sits behind a tunnel; finalising or attaching a large model can take a while.
        signal: AbortSignal.timeout(45000),
        headers: {
          ...signedHeaders(secret, method, path, Math.floor(Date.now() / 1000), body),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(access
            ? { 'CF-Access-Client-Id': access.id, 'CF-Access-Client-Secret': access.secret }
            : {}),
        },
      });
    } catch (error) {
      // Name the step, so a slow MSS is told apart from a slow download or database.
      if (error instanceof Error && error.name === 'TimeoutError')
        throw new MssError(
          504,
          'TIMEOUT',
          `MSS did not answer ${method} ${url.pathname.replace(/[0-9a-f-]{36}/gi, ':id')} in time`,
        );
      throw error;
    }
    const { status } = response;
    if (!response.ok) {
      const parsed = z
        .object({ error: z.object({ code: z.string(), message: z.string() }).passthrough() })
        .passthrough()
        .safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new MssError(status, 'HTTP_ERROR', 'MSS request failed');
      const { error, ...extra } = parsed.data;
      const { code, message, ...fields } = error;
      throw new MssError(status, code, message.replace(/\?\S+/g, '?[redacted]'), {
        ...extra,
        ...fields,
      });
    }
    const data: unknown =
      status === 204
        ? undefined
        : await response.json().catch(() => {
            throw new MssError(status, 'INVALID_RESPONSE', 'MSS returned invalid JSON');
          });
    return { status, data };
  }

  private async json<T>(method: Method, path: string, body?: unknown): Promise<T> {
    return (await this.request(method, path, body)).data as T;
  }
  // Public browsing must never include private hashes, even for a privileged caller.
  listModels({
    kind = 'glb',
    q,
    limit = 48,
    cursor,
  }: { kind?: Kind; q?: string; limit?: number; cursor?: string } = {}) {
    const query = q ? '&q=' + encodeURIComponent(z.string().max(100).parse(q)) : '';
    return this.json<Page<Listing>>(
      'GET',
      '/v1/models?kind=' +
        encodeURIComponent(kind) +
        '&source=sketchfab' +
        query +
        '&limit=' +
        count(limit) +
        (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
    );
  }
  getBySketchfab(uid: string, kind: Kind = 'glb') {
    return this.json<Model>(
      'GET',
      '/v1/sketchfab/' +
        z
          .string()
          .regex(/^[a-zA-Z0-9_-]+$/)
          .parse(uid) +
        '?kind=' +
        encodeURIComponent(kind),
    );
  }
  getByHash(sha256: string) {
    return this.json<Model>('GET', '/v1/models/by-hash/' + hash(sha256));
  }
  createUpload(input: Upload) {
    uuid(input.ownerId);
    uuid(input.sceneId);
    hash(input.sha256);
    count(input.bytes, input.maxBytes);
    if (
      input.kind === 'thumbnail' &&
      (input.maxBytes > 5242880 || !/^image\/(jpeg|png|webp)$/.test(input.contentType))
    )
      throw new Error('Invalid thumbnail');
    return this.json<Created>('POST', '/v1/uploads', input);
  }
  refreshPartUrl(id: string, n: number) {
    return this.json<Part>(
      'POST',
      '/v1/uploads/' + uuid(id) + '/parts/' + count(n, 10000) + '/url',
    );
  }
  async finalizeUpload(id: string) {
    const result = await this.request('POST', '/v1/uploads/' + uuid(id) + '/finalize');
    const data = result.data as Progress;
    if (result.status === 202 && (!('statusUrl' in data) || data.statusUrl !== '/v1/uploads/' + id))
      throw new MssError(502, 'INVALID_RESPONSE', 'Unexpected MSS status path');
    return data;
  }
  getUpload(id: string) {
    return this.json<Progress>('GET', '/v1/uploads/' + uuid(id));
  }
  attach(input: Attach) {
    uuid(input.modelId);
    uuid(input.ownerId);
    uuid(input.sceneId);
    return this.json<Attachment>('POST', '/v1/attachments', input);
  }
  listSceneAttachments(id: string) {
    return this.json<Attachment[]>('GET', '/v1/scenes/' + uuid(id) + '/attachments');
  }
  async readUrl(id: string, ttlSeconds: 300 | 900 = 300, method: 'GET' | 'HEAD' = 'GET') {
    const value = await this.json<{ url: string; expiresAt: string }>(
      'POST',
      '/v1/models/' + uuid(id) + '/read-url' + (method === 'HEAD' ? '?method=HEAD' : ''),
      { ttlSeconds },
    );
    return capability(value.url);
  }
  detachAttachment(id: string) {
    return this.json<{ detached: number }>('POST', '/v1/attachments/' + uuid(id) + '/detach');
  }
  detachScene(id: string) {
    return this.json<{ detached: number }>('POST', '/v1/scenes/' + uuid(id) + '/detach');
  }
  detachOwner(id: string) {
    return this.json<{ detached: number }>('POST', '/v1/owners/' + uuid(id) + '/detach');
  }
  ownerUsage(id: string) {
    return this.json<Usage>('GET', '/v1/owners/' + uuid(id) + '/usage');
  }
  annotations(id: string, langs: string[] = [], version?: number) {
    return this.json<AnnotationSet>(
      'GET',
      '/v1/models/' +
        uuid(id) +
        '/annotations' +
        (version ? '/versions/' + count(version, Number.MAX_SAFE_INTEGER) : '') +
        languages(langs),
    );
  }
  saveAnnotations(
    id: string,
    body: { baseVersion: number; sourceLanguage: string; reason: Reason; annotations: Pin[] },
  ) {
    return this.json<
      Pick<AnnotationSet, 'modelId' | 'version' | 'contentSha256' | 'createdAt'> & {
        deduplicated: boolean;
      }
    >('PUT', '/v1/models/' + uuid(id) + '/annotations', body);
  }
  translate(
    id: string,
    items: ({ annotationId: string; language: string } & Partial<Translation>)[],
  ) {
    count(items.length, 1000);
    return this.json<{ modelId: string; version: number; applied: number; skipped: string[] }>(
      'PATCH',
      '/v1/models/' + uuid(id) + '/annotations/translations',
      { reason: 'translate', items },
    );
  }
  annotationVersions(id: string, cursor?: string) {
    return this.json<Page<Version>>(
      'GET',
      '/v1/models/' +
        uuid(id) +
        '/annotations/versions?limit=50' +
        (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
    );
  }
  lookupAnnotations(modelIds: string[], full = false) {
    count(modelIds.length, 200);
    return this.json<{
      models: Record<
        string,
        {
          version: number;
          annotationCount: number;
          languages: string[];
          updatedAt: string;
          annotations?: Pin[];
        }
      >;
    }>('POST', '/v1/annotations/lookup', { modelIds: modelIds.map(uuid), full });
  }

  // Connectivity probe only. No model metadata leaves the server.
  async checkModels() {
    const { status } = await this.request('GET', '/v1/models?limit=1');
    return status;
  }
}
