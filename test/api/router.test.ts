import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../src/server/api/lib/router';

describe('Web-Standard ApiApp router', () => {
  it('routes dynamic params, repeated queries, cookies, and HEAD requests', async () => {
    const app = createApiApp();
    app.configureCors({ origins: ['https://app.example'], credentials: true });
    app.get('/api/v1/items/:id', (request, reply) => {
      reply.setCookie('session', 'abc', { httpOnly: true, secure: true, sameSite: 'lax' });
      return { id: (request.params as { id: string }).id, query: request.query };
    });

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/items/42?tag=a&tag=b',
      headers: { origin: 'https://app.example' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('https://app.example');
    expect(res.cookies[0]).toMatchObject({ name: 'session', value: 'abc', httpOnly: true, secure: true });
    expect(res.json()).toEqual({ id: '42', query: { tag: ['a', 'b'] } });

    const head = await app.inject({ method: 'HEAD', url: '/api/v1/items/42' });
    expect(head.statusCode).toBe(200);
    expect(head.body).toBe('');
  });

  it('enforces JWT HS256 algorithm and scoped raw JSON body parsing', async () => {
    const app = createApiApp();
    app.configureJwt({ secret: 'super-secret-jwt-key-for-tests-123', defaultExpiresIn: '15m' });
    const hs256 = app.jwt.sign({ sub: 'u1', typ: 'access' });
    expect(app.jwt.verify<{ sub: string }>(hs256).sub).toBe('u1');
    const hs512 = app.jwt.sign({ sub: 'u1', typ: 'access' }, { algorithm: 'HS512' });
    expect(() => app.jwt.verify(hs512)).toThrow();

    await app.register(async (scoped) => {
      scoped.removeContentTypeParser('application/json');
      scoped.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) =>
        done(null, body),
      );
      scoped.post('/api/v1/raw', (request) => ({ isBuffer: Buffer.isBuffer(request.body) }));
    });
    app.post('/api/v1/json', (request) => ({ body: request.body }));

    const rawRes = await app.inject({
      method: 'POST',
      url: '/api/v1/raw',
      headers: { 'content-type': 'application/json' },
      payload: '{"ok":true}',
    });
    expect(rawRes.json()).toEqual({ isBuffer: true });

    const jsonRes = await app.inject({
      method: 'POST',
      url: '/api/v1/json',
      payload: { ok: true },
    });
    expect(jsonRes.json()).toEqual({ body: { ok: true } });
  });

  it('parses multipart fields and file size limits cleanly', async () => {
    const app = createApiApp();
    app.configureMultipart({ fileSize: 1024, files: 1, fields: 5, parts: 10 });
    app.post('/api/v1/upload', async (request) => {
      const fields: Record<string, string> = {};
      let filename = '';
      let size = 0;
      for await (const part of request.parts()) {
        if (part.type === 'field') fields[part.fieldname] = part.value;
        else {
          filename = part.filename;
          size = (await part.toBuffer()).length;
        }
      }
      return { fields, filename, size };
    });

    const boundary = '----testBoundary123';
    const payload = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="title"\r\n\r\nHeart\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="heart.glb"\r\nContent-Type: model/gltf-binary\r\n\r\nglb-bytes\r\n` +
        `--${boundary}--\r\n`,
      'utf8',
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ fields: { title: 'Heart' }, filename: 'heart.glb', size: 9 });
  });
});
