import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import type { ApiApp, ApiHandler, ApiRequest, ApiReply } from '../../lib/router';
import { academyRoutes } from './routes';

const account = { userId: randomUUID(), tenantId: randomUUID() };
type Batch = { transaction: boolean; statements: { sql: string; params: unknown[] }[] };

async function mockGateway(run: (batch: Batch) => unknown[], testCase: () => Promise<void>) {
  const env = { ...process.env };
  const original = global.fetch;
  Object.assign(process.env, {
    DB_GATEWAY_URL: 'https://example.invalid',
    DB_GATEWAY_SECRET: 'x'.repeat(40),
    DB_GATEWAY_ENV: 'staging',
  });
  try {
    global.fetch = async (_, options) => {
      const batch: Batch = JSON.parse(String(options?.body));
      for (const { sql, params } of batch.statements)
        assert.equal((sql.match(/\?/g) ?? []).length, params.length);
      return Response.json({ ok: true, results: run(batch) });
    };
    await testCase();
  } finally {
    global.fetch = original;
    for (const key of ['DB_GATEWAY_URL', 'DB_GATEWAY_SECRET', 'DB_GATEWAY_ENV']) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
  }
}

test('Pioneer certification checks ownership, locks credits and uses one reward key for both paths', async () => {
  let post: ApiHandler;
  await academyRoutes({
    get() {},
    post(_path: string, _auth: unknown, handler: ApiHandler) {
      post = handler;
    },
  } as unknown as ApiApp, { env: {} as never });
  const send = async (body: unknown) =>
    post(
      { principal: { ...account, authMethod: 'jwt', readOnly: false }, body } as ApiRequest,
      { header() {} } as unknown as ApiReply,
    );
  const id = randomUUID(),
    attendee = randomUUID();
  let approved = false;
  let grants = 0;
  await mockGateway(
    ({ transaction, statements }) => {
      const first = statements[0]!.sql;
      if (first.includes('information_schema')) return [{ rows: [[2]] }];
      if (first.includes('platform_access')) return [{ rows: [[approved ? 1 : 0, 0]] }];
      assert.ok(transaction);
      assert.match(first, /FOR UPDATE/);
      const write = statements[1]!,
        reward = statements[2]!;
      assert.match(write.sql, /certificate_id IS NULL/);
      if (!write.sql.includes('JSON_ARRAY_APPEND')) {
        assert.match(write.sql, /w.host_id=\? AND w.pathway=\? AND w.day_no=2/);
        assert.equal(write.params[2], account.userId);
        assert.equal(write.params[4], attendee);
      }
      assert.match(reward.sql, /INSERT IGNORE INTO credit_transactions/);
      assert.match(reward.sql, /pi.status='approved'/);
      assert.deepEqual(reward.params.slice(0, 3), ['workshop-reward:' + id, 5000, 5000]);
      assert.ok(write.params.includes(reward.params.at(-1)));
      grants++;
      return [{}, { affectedRows: 1 }, { affectedRows: grants === 1 ? 1 : 0 }, {}];
    },
    async () => {
      const confirm = { action: 'complete', id, attendee };
      await assert.rejects(send(confirm), /permission/);
      approved = true;
      await send(confirm);
      await send({
        action: 'save',
        id,
        index: 43,
        pathway: 'creating-v1.0.0',
        answer: { text: [], values: [], checked: [true, true] },
      });
      assert.equal(grants, 2);
    },
  );
});
