import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { ApiApp, ApiHandler, ApiRequest, ApiReply } from '../../lib/router';
import type { ApiEnv } from '../../env';
import { digest } from '../../lib/mss-transfer';

test('private library verifies the owner before MSS and never saves capabilities', async (t) => {
  const logged: unknown[] = [];
  for (const level of ['info', 'warn', 'error', 'log'] as const)
    t.mock.method(console, level, (...values: unknown[]) => {
      logged.push(values);
    });
  const writes: unknown[] = [];
  const userId = randomUUID(),
    tenantId = randomUUID(),
    modelId = randomUUID(),
    attachmentId = randomUUID(),
    uploadId = randomUUID();
  const secret = 'mock-secret-only',
    signed = 'https://files.invalid/model?signature=private';
  let source: Record<string, unknown> = {};
  const sources = {
    findMany: async () => (source.id ? [source] : []),
    create: async ({ data }: { data: Record<string, unknown> }) => {
      writes.push(data);
      source = { ...data, createdAt: new Date() };
      return source;
    },
    findFirst: async ({ where }: { where: Record<string, unknown> }) =>
      Object.entries(where).every(([k, v]) => v === source[k]) ? source : null,
    update: async ({ data }: { data: Record<string, unknown> }) => {
      writes.push(data);
      Object.assign(source, data);
      return source;
    },
    updateMany: async ({ data }: { data: Record<string, unknown> }) => {
      writes.push(data);
      Object.assign(source, data);
      return { count: 1 };
    },
    deleteMany: async () => ({ count: 1 }),
  };
  // Inject before the DB package is loaded in this isolated node:test process.
  const fake = {
    $transaction: (work: (db: unknown) => unknown) => work({ learningSource: sources }),
  };
  Object.assign(globalThis, { __lessonCloudPrisma: fake, __lessonCloudPlatformPrisma: fake });
  const load = createRequire(import.meta.url);
  const { buildGlbFixture } = load('@lessoncloud/db') as typeof import('@lessoncloud/db');
  const { privateLibraryRoutes } = load('./library') as typeof import('./library');
  const bytes = buildGlbFixture(12);
  const handlers = new Map<string, ApiHandler>();
  const register = (path: string, _opts: unknown, handler: ApiHandler) =>
    handlers.set(path, handler);
  const app = {
    post: register,
    get: register,
    delete: register,
    patch: register,
    put: register,
  } as unknown as ApiApp;
  const env = {
    MODEL_STORAGE_URL: 'https://storage.invalid',
    MODEL_STORAGE_HMAC_SECRET: secret,
  } as ApiEnv;
  await privateLibraryRoutes(app, { env });
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: URL | string, init: RequestInit) => {
    const path = new URL(url).pathname;
    requests.push(path);
    if (String(url) === signed) {
      assert.equal(init.credentials, 'omit');
      assert.equal(init.headers, undefined);
      return new Response(new Uint8Array(bytes));
    }
    if (path === '/v1/uploads')
      return Response.json({
        status: 'upload_required',
        uploadId,
        partSize: bytes.length,
        parts: [{ headers: {}, method: 'PUT', partNumber: 1, url: signed, secret }],
      });
    if (path.endsWith('/finalize'))
      return Response.json({ model: { id: modelId }, attachment: { id: attachmentId } });
    if (path.endsWith('/attachments'))
      return Response.json([{ id: attachmentId, modelId, kind: 'glb' }]);
    if (path.endsWith('/read-url')) return Response.json({ url: signed, secret });
    throw Error('Unexpected request');
  });
  const reply = {
    header() {
      return this;
    },
    redirect(url: string) {
      return url;
    },
  } as unknown as ApiReply;
  const call = (path: string, owner = userId) =>
    Promise.resolve(
      handlers.get('/learning/library/' + path)!(
        {
          principal: { userId: owner, tenantId, permissions: ['learning:manage'] },
          params: { id: source.id },
          method: 'GET',
          body: { fileName: 'demo.glb', sizeBytes: bytes.length, sha256: digest(bytes) },
        } as unknown as ApiRequest,
        reply,
      ),
    );
  const intent = await call('upload-intent');
  assert.ok(!JSON.stringify(intent).includes(secret));
  assert.match(JSON.stringify(intent), /signature=private/);
  const before = requests.length;
  await assert.rejects(call(':id/finish', randomUUID()), /not found/i);
  assert.equal(requests.length, before);
  const result = await call(':id/finish');
  assert.equal(source.status, 'ready');
  assert.ok(!JSON.stringify(result).includes(secret));
  assert.ok(!JSON.stringify(writes).includes('signature=private'));
  assert.ok(!JSON.stringify(writes).includes(secret));
  assert.ok(JSON.stringify(writes).includes(attachmentId));
  const after = requests.length;
  await assert.rejects(call(':id/file', randomUUID()), /not found/i);
  assert.equal(requests.length, after);
  assert.equal(await call(':id/file'), signed);
  assert.ok(!JSON.stringify(logged).includes('signature=private'));
  assert.ok(!JSON.stringify(logged).includes(secret));
});
