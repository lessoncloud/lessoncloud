import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GatewayError, type GatewayStatement } from './db-gateway';
import { BATCHABLE, ReadBatcher } from './gateway-adapter';

const answer = (sql: string) => ({ affectedRows: 0, insertId: null, rows: [[sql]] });

test('reads that start together share one round trip, and each gets its own answer', async () => {
  const trips: number[] = [];
  const reads = new ReadBatcher(async (statements) => {
    trips.push(statements.length);
    return statements.map((s) => answer(s.sql));
  });
  const results = await Promise.all(['a', 'b', 'c'].map((sql) => reads.run({ sql })));
  assert.deepEqual(results.map((r) => r.rows![0]![0]), ['a', 'b', 'c']);
  assert.deepEqual(trips, [3]);
  await reads.run({ sql: 'd' });
  assert.deepEqual(trips, [3, 1]);
});

test('a bad query fails alone', async () => {
  const send = async (statements: GatewayStatement[]) => {
    if (statements.some((s) => s.sql === 'bad'))
      throw new GatewayError(400, { ok: false, error: 'query_failed' });
    return statements.map((s) => answer(s.sql));
  };
  const reads = new ReadBatcher(send);
  const settled = await Promise.allSettled(['a', 'bad', 'c'].map((sql) => reads.run({ sql })));
  assert.deepEqual(settled.map((s) => s.status), ['fulfilled', 'rejected', 'fulfilled']);
});

test('an unreachable database fails every waiting read once, without retrying each', async () => {
  let trips = 0;
  const reads = new ReadBatcher(async () => {
    trips++;
    throw new GatewayError(0, null, 'timeout');
  });
  const settled = await Promise.allSettled(['a', 'b'].map((sql) => reads.run({ sql })));
  assert.ok(settled.every((s) => s.status === 'rejected'));
  assert.equal(trips, 1);
});

test('only plain reads are batched', () => {
  for (const sql of ['SELECT 1', '\n  WITH x AS (SELECT 1) SELECT * FROM x']) assert.ok(BATCHABLE.test(sql));
  for (const sql of ['INSERT INTO t SELECT 1', 'UPDATE t SET a = 1', 'SELECT * FROM t FOR UPDATE', "SELECT GET_LOCK('a', 1)"])
    assert.ok(!BATCHABLE.test(sql), sql);
});
