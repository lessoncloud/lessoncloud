import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  buildInserts,
  groupRequests,
  pgPageQuery,
  pgSelectExpression,
  splitSqlStatements,
  toGatewayValue,
} from '@/server/mysql-migration';

const nullableJson = { name: 'tags', dataType: 'longtext', nullable: true };
const requiredJson = { ...nullableJson, nullable: false };

describe('pgSelectExpression', () => {
  it('reads timestamps as UTC text in the format MySQL DATETIME(3) takes', () => {
    expect(
      pgSelectExpression({ name: 'created_at', dataType: 'timestamp without time zone' }),
    ).toBe(`to_char("created_at", 'YYYY-MM-DD HH24:MI:SS.MS') AS "created_at"`);
    expect(pgSelectExpression({ name: 'seen_at', dataType: 'timestamp with time zone' })).toBe(
      `to_char("seen_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.MS') AS "seen_at"`,
    );
  });

  it('reads lists as JSON and wide numbers, enums and uuids as text', () => {
    expect(pgSelectExpression({ name: 'tags', dataType: 'ARRAY' })).toBe(
      `to_json("tags")::text AS "tags"`,
    );
    expect(pgSelectExpression({ name: 'size', dataType: 'bigint' })).toBe(`"size"::text AS "size"`);
    expect(pgSelectExpression({ name: 'status', dataType: 'USER-DEFINED' })).toBe(
      `"status"::text AS "status"`,
    );
    expect(pgSelectExpression({ name: 'id', dataType: 'uuid' })).toBe(`"id"::text AS "id"`);
  });

  it('keeps booleans and 32-bit integers as they are', () => {
    expect(pgSelectExpression({ name: 'active', dataType: 'boolean' })).toBe(`"active"`);
    expect(pgSelectExpression({ name: 'revision', dataType: 'integer' })).toBe(`"revision"`);
  });

  it('quotes awkward identifiers', () => {
    expect(pgSelectExpression({ name: 'a"b', dataType: 'text' })).toBe(`"a""b"::text AS "a""b"`);
  });
});

describe('pgPageQuery', () => {
  it('pages in primary-key order', () => {
    const sql = pgPageQuery(
      'users',
      [{ name: 'id', dataType: 'uuid' }],
      ['tenant_id', 'id'],
      500,
      1000,
    );
    expect(sql).toBe(
      `SELECT "id"::text AS "id" FROM "users" ORDER BY "tenant_id", "id" LIMIT 500 OFFSET 1000`,
    );
  });
});

describe('toGatewayValue', () => {
  const array = { name: 'tags', dataType: 'ARRAY' };
  const text = { name: 'title', dataType: 'text' };

  it('turns a null list into [] when the MySQL Json column is NOT NULL', () => {
    expect(toGatewayValue(null, array, requiredJson)).toBe('[]');
    expect(toGatewayValue(null, array, nullableJson)).toBeNull();
    expect(toGatewayValue(null, text, requiredJson)).toBeNull();
  });

  it('never sends a float or bigint the gateway could round', () => {
    expect(toGatewayValue(3, text, nullableJson)).toBe(3);
    expect(toGatewayValue(0.1, text, nullableJson)).toBe('0.1');
    expect(toGatewayValue(9007199254740993n, text, nullableJson)).toBe('9007199254740993');
    expect(toGatewayValue(new Date('2026-12-21T09:00:00.123Z'), text, nullableJson)).toBe(
      '2026-12-21 09:00:00.123',
    );
  });
});

describe('splitSqlStatements', () => {
  it('splits the real MySQL schema into its CREATE and ALTER statements', () => {
    const sql = readFileSync(resolve(__dirname, '../prisma/mysql/schema.sql'), 'utf8');
    const statements = splitSqlStatements(sql);
    expect(statements.filter((s) => s.startsWith('CREATE TABLE'))).toHaveLength(73);
    expect(statements.every((s) => /^(CREATE|ALTER) TABLE/.test(s))).toBe(true);
  });
});

describe('buildInserts', () => {
  const columns = [
    { name: 'id', base64: false },
    { name: 'blob', base64: true },
  ];

  it('packs rows into multi-row INSERTs within the placeholder limit', () => {
    const rows = Array.from({ length: 5 }, (_, i) => [String(i), 'AA=='] as (string | null)[]);
    const statements = buildInserts('files', columns, rows, {
      maxParams: 4,
      maxStatementBytes: 1e9,
    });
    expect(statements).toHaveLength(3);
    expect(statements[0]).toEqual({
      sql: 'INSERT INTO `files` (`id`, `blob`) VALUES (?, FROM_BASE64(?)), (?, FROM_BASE64(?))',
      params: ['0', 'AA==', '1', 'AA=='],
    });
    expect(statements.flatMap((s) => s.params)).toHaveLength(10);
  });

  it('starts a new INSERT before a statement grows too large', () => {
    const rows = [['a'.repeat(50)], ['b'.repeat(50)], ['c']];
    const statements = buildInserts('t', [{ name: 'v', base64: false }], rows, {
      maxParams: 1000,
      maxStatementBytes: 80,
    });
    expect(statements.map((s) => s.params?.length)).toEqual([1, 2]);
  });
});

describe('groupRequests', () => {
  it('repeats the prefix in every request and keeps each under 100 statements', () => {
    const statements = Array.from({ length: 250 }, (_, i) => ({ sql: `SELECT ${i}` }));
    const prefix = [{ sql: 'SET FOREIGN_KEY_CHECKS = 0' }];
    const requests = groupRequests(statements, prefix);
    expect(requests.map((r) => r.length)).toEqual([100, 100, 53]);
    expect(requests.every((r) => r[0] === prefix[0])).toBe(true);
    expect(requests.flat().filter((s) => s !== prefix[0])).toHaveLength(250);
  });
});
