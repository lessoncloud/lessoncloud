import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { accompanyingWrites } from './extension-write';
import { projections } from './extension-sql';

test('backfill never replaces existing rows or appends a second opening grant', () => {
  const inserts = [...projections('users'), ...projections('learning_sources'), ...projections('lesson_plans')];
  assert.equal(inserts.length, 6);
  for (const { sql } of inserts) {
    assert.match(sql, /^INSERT INTO/);
    assert.match(sql, /NOT EXISTS/);
    assert.doesNotMatch(sql, /DELETE|UPDATE|REPLACE/);
  }
});

test('tenant and primary key are mandatory on projected updates', () => {
  assert.throws(() => accompanyingWrites('UPDATE `lesson_plans` SET `definition` = ? WHERE `id` = ?', ['{}','1']));
  assert.deepEqual(accompanyingWrites('UPDATE `users` SET `status` = ? WHERE `id` = ?', ['active','1']), []);
});

test('real Prisma gateway batches account, scene and objective writes with their parents', async () => {
  const saved = global.fetch;
  const env = { ...process.env };
  const tenantId = randomUUID(), id = randomUUID();
  const writes: string[][] = [];
  try {
    Object.assign(process.env, {
      DB_GATEWAY_URL: 'https://example.invalid', DB_GATEWAY_SECRET: 'x'.repeat(40), DB_GATEWAY_ENV: 'staging',
    });
    global.fetch = async (_, options) => {
      const request = JSON.parse(String(options?.body));
      const statements: { sql: string; params: unknown[] }[] = request.statements;
      if (/^(INSERT|UPDATE)/.test(statements[0]!.sql)) {
        assert.equal(request.transaction, true);
        for (const extra of statements.slice(1)) assert.deepEqual(extra.params, [tenantId, id]);
        writes.push(statements.map(s => s.sql));
      }
      return Response.json({ ok: true, results: statements.map(() => ({
        affectedRows: 1, columns: [{ name: 'id', type: 'VAR_STRING', flags: [], len: 36 }], rows: [[id]],
      })) });
    };
    const { withTenant } = await import('./tenant');
    await withTenant(tenantId, async db => {
      await db.user.create({ data: { id, tenantId, fullName: 'Test', email: 'test@example.invalid' }, select: { id: true } });
      await db.lessonPlan.updateMany({ where: { id, ownerId: id, revision: 3 },
        data: { definition: { objectives: ['Compare'] }, revision: { increment: 1 } } });
      await db.learningSource.updateMany({ where: { id, ownerId: id, storagePath: 'scene:json' },
        data: { metadata: { scene: { project: {} } } } });
    });
    assert.equal(writes.length, 3);
    assert.match(writes[0]!.join(' '), /INSERT INTO subscriptions/);
    assert.match(writes[0]!.join(' '), /INSERT INTO credit_transactions/);
    assert.match(writes[1]!.join(' '), /INSERT INTO lesson_objectives/);
    assert.match(writes[2]!.join(' '), /INSERT INTO scene_models/);
  } finally {
    global.fetch = saved;
    for (const name of ['DB_GATEWAY_URL','DB_GATEWAY_SECRET','DB_GATEWAY_ENV']) {
      if (env[name] === undefined) delete process.env[name];
      else process.env[name] = env[name];
    }
  }
});
