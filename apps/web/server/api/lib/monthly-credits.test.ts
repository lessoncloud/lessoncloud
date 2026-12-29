import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import type { ApiApp, ApiHandler, ApiRequest, ApiReply } from './router';
import { monthlyBalance } from './monthly-credits';
import { teamRoutes } from '../modules/lesson-plans/teams';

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

test('monthly grants lock the account, recheck coverage and skip repeated or inactive requests', async () => {
  let writes = 0;
  let active = true;
  await mockGateway(
    ({ transaction, statements }) => {
      if (!transaction)
        return [
          { rows: [['plus', active ? 'active' : 'paused', writes ? '200000' : '42', active ? writes : 0]] },
        ];
      writes++;
      assert.match(statements[0]!.sql, /FOR UPDATE/);
      const insert = statements[1]!;
      assert.match(insert.sql, /m.id IS NULL/);
      assert.match(insert.sql, /:500000/);
      assert.doesNotMatch(insert.sql, /:20000'/);
      assert.deepEqual(insert.params, [200000, 200000, account.userId, account.tenantId, 'plus']);
      return [{}, { affectedRows: 1 }, {}];
    },
    async () => {
      assert.equal((await monthlyBalance(account, false)).remaining, 42);
      assert.equal((await monthlyBalance(account)).remaining, 200000);
      assert.equal((await monthlyBalance(account)).plan, 'Plus');
      active = false;
      assert.equal((await monthlyBalance(account)).status, 'paused');
      assert.equal(writes, 1);
    },
  );
});

test('teaching teams enforce active Pro ownership, membership, revision and write access', async () => {
  let post: ApiHandler;
  teamRoutes({
    get() {},
    post(_path: string, _auth: unknown, handler: ApiHandler) {
      post = handler;
    },
  } as unknown as ApiApp);
  const send = async (body: unknown, readOnly = false) =>
    post(
      { principal: { ...account, authMethod: 'jwt', readOnly }, body } as ApiRequest,
      { header() {} } as unknown as ApiReply,
    );
  let writes = 0;
  await mockGateway(
    ({ statements: [statement] }) => {
      const sql = statement!.sql;
      if (sql.startsWith('SELECT')) return [{ rows: [[1]] }];
      writes++;
      assert.match(sql, /s.plan_code='pro'/);
      assert.match(sql, /s.status='active'/);
      if (sql.includes('t.drafts=')) {
        assert.match(sql, /JSON_CONTAINS_PATH/);
        assert.match(sql, /t.revision=\?/);
      }
      return [{ affectedRows: 0 }];
    },
    async () => {
      await assert.rejects(send({ action: 'invite' }, true), /permission/);
      await assert.rejects(
        send({ action: 'remove', owner: randomUUID(), member: randomUUID() }),
        /permission/,
      );
      await assert.rejects(send({ action: 'create', name: 'Physics' }), /access changed/);
      await assert.rejects(
        send({ action: 'save', owner: randomUUID(), revision: 1, title: 'Saturn', notes: 'Compare views' }),
        /access changed/,
      );
      assert.equal(writes, 2);
    },
  );
});
