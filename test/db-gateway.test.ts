import { createHash, createHmac } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import {
  GatewayError,
  gatewayConfigFromEnv,
  gatewayQuery,
  rowsToObjects,
  signGatewayRequest,
  type GatewayConfig,
} from '@/server/db-gateway';

const config: GatewayConfig = {
  url: 'https://gateway.test/db/index.php',
  env: 'staging',
  secret: 'a'.repeat(64),
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('signGatewayRequest', () => {
  it('signs env, timestamp, nonce and body hash exactly as index.php checks them', () => {
    const body = '{"statements":[{"sql":"SELECT 1","params":[]}],"transaction":false}';
    const headers = signGatewayRequest(
      config,
      body,
      new Date(1_700_000_000_500),
      'nonce_0123456789abcdef',
    );

    const expected = createHmac('sha256', config.secret)
      .update(
        `staging\n1700000000\nnonce_0123456789abcdef\n${createHash('sha256').update(body).digest('hex')}`,
      )
      .digest('hex');
    expect(headers).toMatchObject({
      'X-Gateway-Env': 'staging',
      'X-Gateway-Timestamp': '1700000000',
      'X-Gateway-Nonce': 'nonce_0123456789abcdef',
      'X-Gateway-Signature': expected,
    });
  });

  it('makes a fresh nonce the gateway accepts', () => {
    const nonce = signGatewayRequest(config, '{}')['X-Gateway-Nonce'];
    expect(nonce).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(signGatewayRequest(config, '{}')['X-Gateway-Nonce']).not.toBe(nonce);
  });
});

describe('gatewayConfigFromEnv', () => {
  it('names every missing variable', () => {
    expect(() => gatewayConfigFromEnv({})).toThrow(
      /DB_GATEWAY_URL, DB_GATEWAY_ENV, DB_GATEWAY_SECRET/,
    );
  });

  it('rejects an unknown env and plain http', () => {
    const env = { DB_GATEWAY_URL: config.url, DB_GATEWAY_SECRET: config.secret };
    expect(() => gatewayConfigFromEnv({ ...env, DB_GATEWAY_ENV: 'dev' })).toThrow(
      /prod" or "staging/,
    );
    expect(() =>
      gatewayConfigFromEnv({ ...env, DB_GATEWAY_ENV: 'prod', DB_GATEWAY_URL: 'http://x/db' }),
    ).toThrow(/https/);
  });
});

describe('gatewayQuery', () => {
  it('returns results and maps rows to objects', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, {
        ok: true,
        results: [
          {
            columns: [
              { name: 'id', type: 'LONG', flags: [], len: 11 },
              { name: 'title', type: 'VAR_STRING', flags: [], len: 255 },
            ],
            rows: [[1, 'Cells']],
            affectedRows: 0,
            insertId: null,
          },
        ],
      }),
    );
    const [result] = await gatewayQuery([{ sql: 'SELECT id, title FROM lessons' }], {
      config,
      fetchImpl,
    });
    expect(rowsToObjects(result!)).toEqual([{ id: 1, title: 'Cells' }]);

    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({
      statements: [{ sql: 'SELECT id, title FROM lessons', params: [] }],
      transaction: false,
    });
  });

  it('retries database_unavailable once with a new nonce', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(503, { ok: false, error: 'database_unavailable' }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, results: [] }));
    await expect(gatewayQuery([{ sql: 'SELECT 1' }], { config, fetchImpl })).resolves.toEqual([]);

    const nonces = fetchImpl.mock.calls.map(
      ([, init]) =>
        (init as RequestInit & { headers: Record<string, string> }).headers['X-Gateway-Nonce'],
    );
    expect(nonces[0]).not.toBe(nonces[1]);
  });

  it('does not retry authentication or SQL errors', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(400, {
        ok: false,
        error: 'query_failed',
        code: 1062,
        message: 'Duplicate entry',
      }),
    );
    const error = await gatewayQuery([{ sql: 'INSERT ...' }], { config, fetchImpl }).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(GatewayError);
    expect(error).toMatchObject({ code: 'query_failed', status: 400, retryable: false });
    expect(error.body.code).toBe(1062);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('reports a non-JSON reply such as an HTML error page', async () => {
    const fetchImpl = vi.fn(async () => new Response('<h1>404 Not Found</h1>', { status: 404 }));
    await expect(gatewayQuery([{ sql: 'SELECT 1' }], { config, fetchImpl })).rejects.toThrow(
      /HTTP 404, not JSON/,
    );
  });

  it('refuses an empty batch before sending', async () => {
    const fetchImpl = vi.fn();
    await expect(gatewayQuery([], { config, fetchImpl })).rejects.toThrow(/between 1 and 100/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
