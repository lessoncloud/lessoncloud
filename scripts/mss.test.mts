import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MssClient, MssError, mssConfig, signedHeaders } from '../apps/web/server/api/lib/mss';

const secret = 'test-only';
const origin = 'https://mss.invalid';
const env = { MSS_BASE_URL: origin, MSS_HMAC_SECRET: secret };
test('signs the empty body and exact query string', () => {
  const headers = signedHeaders(secret, 'GET', '/v1/models?limit=1', 1700000000);
  assert.equal(
    headers['X-Signature'],
    'cdc9ee4fb655059218e717f47f9231cc9da4c7027d9886ba22feb4b97b110a48',
  );
});
test('signs exact serialized JSON', () => {
  const headers = signedHeaders(secret, 'POST', '/v1/uploads', 1700000000, '{"name":"test"}');
  assert.equal(
    headers['X-Signature'],
    '216a65cf8ed9f6667663157b7c3db8589309fe55757f977a8de63b2973b37bcf',
  );
});
test('disabled by default, validates required settings and origin', () => {
  assert.equal(mssConfig({}), undefined);
  for (const bad of [
    { MSS_ENABLED: 'true' },
    { MSS_BASE_URL: origin },
    { MSS_HMAC_SECRET: secret },
    { ...env, MSS_CF_ACCESS_CLIENT_ID: 'id' },
    { ...env, MSS_BASE_URL: 'http://example.com' },
    { ...env, MSS_BASE_URL: origin + '?token=x' },
  ])
    assert.throws(() => mssConfig(bad));
});
test('readiness is anonymous and model probe returns only a status', async () => {
  const client = new MssClient(
    { origin, secret, access: { id: 'id', secret: 'token' } },
    async (url, init) => {
      assert.equal(init?.redirect, 'error');
      assert.equal(init?.cache, 'no-store');
      const headers = new Headers(init?.headers);
      if (String(url) === origin + '/readyz') {
        assert.equal(init?.headers, undefined);
        return new Response('ok');
      }
      assert.equal(String(url), origin + '/v1/models?limit=1');
      assert.equal(headers.get('CF-Access-Client-Secret'), 'token');
      assert.ok(headers.has('X-Signature'));
      assert.equal(init?.body, undefined);
      return Response.json({ models: [{ url: 'https://example.com/?token=sensitive' }] });
    },
  );
  assert.equal(await client.ready(), 200);
  assert.equal(await client.checkModels(), 200);
});
test('preserves structured error version, suppresses query and does not retry', async () => {
  let calls = 0;
  const client = new MssClient({ origin, secret }, async () => {
    calls++;
    return Response.json(
      {
        error: {
          code: 'VERSION_CONFLICT',
          message: 'conflict https://mss.invalid/?token=sensitive',
          currentVersion: 4,
        },
      },
      { status: 409 },
    );
  });
  await assert.rejects(
    client.checkModels(),
    (e: unknown) =>
      e instanceof MssError &&
      e.status === 409 &&
      e.code === 'VERSION_CONFLICT' &&
      e.details.currentVersion === 4 &&
      !String(e).includes('sensitive'),
  );
  assert.equal(calls, 1);
});
test('refuses a 200 HTML challenge or a non-JSON 401', async () => {
  for (const status of [200, 401]) {
    const client = new MssClient(
      { origin, secret },
      async () => new Response('<html>Denied</html>', { status }),
    );
    await assert.rejects(
      client.checkModels(),
      (e: unknown) => e instanceof MssError && e.status === status,
    );
  }
});

import {
  activeUrl,
  verifiedChunks,
  uploadBytes,
  finish,
  lookup,
  withRollback,
  publicPart,
  digest,
} from '../apps/web/server/api/lib/mss-transfer';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
const ownerId = randomUUID(),
  sceneId = randomUUID(),
  modelId = randomUUID(),
  attachmentId = randomUUID(),
  uploadId = randomUUID();
const link = { modelId, attachmentId, kind: 'glb' as const };
const completed = { model: { id: modelId }, attachment: { id: attachmentId } };
const input = { ownerId, sceneId, kind: link.kind, contentType: 'model/gltf-binary', maxBytes: 50 };
const clientFor = (fn: (path: string, options: RequestInit) => Response) =>
  new MssClient({ origin, secret }, async (url, init) =>
    fn(String(url).slice(origin.length), init!),
  );
test('existing MODEL_STORAGE pair works and never mixes two deployments', () => {
  assert.equal(
    mssConfig({ MODEL_STORAGE_URL: origin, MODEL_STORAGE_HMAC_SECRET: secret })?.origin,
    origin,
  );
  assert.throws(() => mssConfig({ MSS_BASE_URL: origin, MODEL_STORAGE_HMAC_SECRET: secret }));
});
test('lookup treats only 404 as a cache miss', async () => {
  for (const status of [200, 404, 401, 403, 500]) {
    const client = clientFor((path) => {
      assert.equal(path, '/v1/sketchfab/abc?kind=glb');
      return Response.json(
        status === 200 ? { id: modelId } : { error: { code: 'FAILED', message: 'failure' } },
        { status },
      );
    });
    if (status === 200) assert.equal((await lookup(client, 'abc', 'glb'))?.id, modelId);
    else if (status === 404) assert.equal(await lookup(client, 'abc', 'glb'), null);
    else await assert.rejects(lookup(client, 'abc', 'glb'), MssError);
  }
});
test('exists uses one signed POST and only retains IDs and kind', async () => {
  const bytes = Buffer.from('sample');
  const client = clientFor((path, init) => {
    assert.equal(path, '/v1/uploads');
    const headers = new Headers(init.headers);
    const body = String(init.body);
    assert.equal(
      headers.get('X-Signature'),
      signedHeaders(secret, 'POST', path, Number(headers.get('X-Timestamp')), body)['X-Signature'],
    );
    assert.equal(JSON.parse(body).sha256, digest(bytes));
    return Response.json({
      ...completed,
      status: 'exists',
      url: 'https://invalid/?signed=private',
    });
  });
  assert.deepEqual(await uploadBytes(client, input, bytes), link);
});
test('multipart sends exact raw slices without credentials and polls a 202', async () => {
  const chunks: Buffer[] = [];
  const server = createServer(async (req, res) => {
    assert.equal(req.method, 'PUT');
    for (const k of [
      'authorization',
      'cookie',
      'cf-access-client-secret',
      'x-signature',
      'x-timestamp',
    ])
      assert.equal(req.headers[k], undefined);
    assert.equal(req.headers['x-part'], 'yes');
    for await (const chunk of req) chunks.push(chunk);
    res.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const parts = [1, 2].map((n) => ({
      partNumber: n,
      method: 'PUT',
      headers: { 'x-part': 'yes', 'content-length': String(n === 1 ? 3 : 2) },
      url: 'http://127.0.0.1:' + address.port + '/' + n + '?signed=yes',
    }));
    const statusUrl = '/v1/uploads/' + uploadId;
    let polls = 0;
    const client = clientFor((path, init) => {
      if (path === '/v1/uploads')
        return Response.json({ status: 'upload_required', uploadId, partSize: 3, parts });
      assert.equal(init.body, undefined);
      if (path === statusUrl + '/finalize')
        return Response.json({ status: 'verifying', statusUrl }, { status: 202 });
      assert.equal(path, statusUrl);
      polls++;
      return Response.json(completed);
    });
    assert.deepEqual(await uploadBytes(client, input, Buffer.from('abcde')), link);
    assert.deepEqual(
      chunks.map((b) => b.toString()),
      ['abc', 'de'],
    );
    assert.equal(polls, 1);
  } finally {
    server.close();
  }
});
test('finalize handles missing parts, rejected content and ambiguous connection loss', async () => {
  for (const status of [409, 422]) {
    const client = clientFor(() =>
      Response.json({ error: { code: 'INVALID', message: 'no' } }, { status }),
    );
    await assert.rejects(finish(client, uploadId), status === 409 ? /incomplete/ : /fresh upload/);
  }
  const calls: string[] = [];
  const client = clientFor((path, init) => {
    calls.push(init.method!);
    if (path.endsWith('/finalize')) throw new TypeError('lost');
    return Response.json(completed);
  });
  assert.deepEqual(await finish(client, uploadId), completed);
  assert.deepEqual(calls, ['POST', 'GET']);
});
test('attachment rollback detaches only new IDs without sending a body', async () => {
  const calls: string[] = [];
  const client = clientFor((path, init) => {
    calls.push(path);
    assert.equal(init.body, undefined);
    return Response.json({ detached: 1 });
  });
  await assert.rejects(
    withRollback(client, [link], async () => {
      throw new Error('DB failure');
    }),
    /DB failure/,
  );
  assert.deepEqual(calls, ['/v1/attachments/' + attachmentId + '/detach']);
});
test('authorised model read verifies exact active link, requests 300 seconds and returns URL only', async () => {
  let active = false;
  const client = clientFor((path, init) => {
    if (path.includes('/scenes/'))
      return Response.json(active ? [{ id: attachmentId, modelId, kind: 'glb' }] : []);
    assert.ok(active);
    assert.equal(path, '/v1/models/' + modelId + '/read-url');
    assert.deepEqual(JSON.parse(String(init.body)), { ttlSeconds: 300 });
    return Response.json({ url: 'https://download.invalid/file?part=1', secret });
  });
  await assert.rejects(activeUrl(client, sceneId, link), /not found/i);
  active = true;
  assert.equal(await activeUrl(client, sceneId, link), 'https://download.invalid/file?part=1');
});
test('part output has no service credential headers or extra response fields', () => {
  const part = {
    partNumber: 1,
    headers: { 'Content-Length': '3' },
    url: 'https://download.invalid/part',
    method: 'PUT' as const,
    secret,
  };
  assert.deepEqual(Object.keys(publicPart(part)).sort(), [
    'headers',
    'method',
    'partNumber',
    'url',
  ]);
  assert.deepEqual(publicPart(part).headers, {});
  assert.throws(() => publicPart({ ...part, headers: { 'CF-Access-Client-Secret': secret } }));
});
test('public catalog signs encoded query in order and fixes source to Sketchfab', async () => {
  const client = clientFor((path, init) => {
    assert.equal(
      path,
      '/v1/models?kind=glb&source=sketchfab&q=diesel%20train&limit=48&cursor=a%2Bb',
    );
    const h = new Headers(init.headers);
    assert.equal(
      h.get('x-signature'),
      signedHeaders(secret, 'GET', path, Number(h.get('x-timestamp')))['X-Signature'],
    );
    return Response.json({ items: [], nextCursor: null });
  });
  await client.listModels({ q: 'diesel train', cursor: 'a+b' });
});

test('annotation edits use versioned PUT and translations use PATCH without baseVersion', async () => {
  const client = clientFor((path, init) => {
    if (init.method === 'GET') {
      assert.equal(path, '/v1/models/' + modelId + '/annotations?languages=en,hi');
      return Response.json({ version: 0, annotations: [] });
    }
    const body = JSON.parse(String(init.body));
    if (init.method === 'PUT') {
      assert.equal(body.baseVersion, 0);
      return Response.json({ version: 1 }, { status: 201 });
    }
    assert.equal(init.method, 'PATCH');
    assert.equal(body.baseVersion, undefined);
    assert.equal(path, '/v1/models/' + modelId + '/annotations/translations');
    return Response.json({ applied: 1 });
  });
  await client.annotations(modelId, ['en', 'hi']);
  assert.equal(
    (
      await client.saveAnnotations(modelId, {
        baseVersion: 0,
        sourceLanguage: 'en',
        reason: 'edit',
        annotations: [],
      })
    ).version,
    1,
  );
  assert.equal(
    (await client.translate(modelId, [{ annotationId: randomUUID(), language: 'hi', body: 'पाठ' }]))
      .applied,
    1,
  );
});
test('refuses a foreign verification URL without signing a second request', async () => {
  let calls = 0;
  const client = clientFor(() => {
    calls++;
    return Response.json(
      { status: 'verifying', statusUrl: 'https://elsewhere.invalid' },
      { status: 202 },
    );
  });
  await assert.rejects(finish(client, uploadId), MssError);
  assert.equal(calls, 1);
});

test('offline stream refreshes expired URLs and rejects digest mismatch', async (t) => {
  const client = clientFor((path, init) => {
    if (path.endsWith('/attachments'))
      return Response.json([{ id: attachmentId, modelId, kind: 'glb' }]);
    assert.equal(JSON.parse(String(init.body)).ttlSeconds, 900);
    return Response.json({ url: 'https://files.invalid/download?signed=example' });
  });
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.equal(init.credentials, 'omit');
    assert.equal(init.headers, undefined);
    return attempts++ === 0 ? new Response(null, { status: 403 }) : new Response('abc');
  });
  const read = async (sha: string) => {
    const chunks: Uint8Array[] = [];
    for await (const chunk of verifiedChunks(client, sceneId, link, 3, sha, 'offline'))
      chunks.push(chunk);
    return Buffer.concat(chunks).toString();
  };
  assert.equal(await read(digest(Buffer.from('abc'))), 'abc');
  assert.equal(attempts, 2);
  await assert.rejects(read('0'.repeat(64)), /failed verification/);
});
