/**
 * Copy all app data from Supabase Postgres to cPanel MySQL, through the database gateway.
 *
 *   SOURCE_DATABASE_URL='postgresql://postgres:...@db.<ref>.supabase.co:5432/postgres' \
 *     npm run db:migrate:mysql --dry-run                 # read everything, write nothing
 *   ... npm run db:migrate:mysql --create-schema         # staging: create the app tables, then copy
 *   ... npm run db:migrate:mysql --env prod --create-schema --yes
 *
 * Options
 *   --source-url <url>  Postgres to read from (or SOURCE_DATABASE_URL). Use a role that bypasses
 *                       Row-Level Security, e.g. Supabase's `postgres` user. Never read as void_app.
 *   --env staging|prod  Target MySQL (default DB_GATEWAY_ENV). prod reads DB_GATEWAY_SECRET_PROD
 *                       and needs --yes.
 *   --create-schema     Create the tables from cpanel/database/schema.sql if the database has none.
 *   --upgrade-schema    Apply cpanel/database/upgrades.sql (adds columns newer than an existing schema).
 *   --replace           Delete existing rows in the target tables first. Without it the script
 *                       stops if any target table has rows, so a rerun never duplicates data.
 *   --only a,b          Copy only these tables (with --replace, only these are emptied).
 *   --dry-run           Read and convert everything, print the plan and counts, write nothing.
 *   --yes               Required for --env prod.
 *
 * After the copy, sign-in data moves out of Supabase Auth: each user's bcrypt password hash
 * (auth.users.encrypted_password) and Google subject id (auth.identities) are written to
 * users.password_hash / users.google_id, so people keep their passwords and Google sign-in.
 *
 * Stop writes to the app while it runs (maintenance mode or scale to zero): rows written to
 * Supabase after a table has been copied are not picked up. Postgres functions, triggers and RLS
 * policies are not copied; MySQL has no RLS.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import pgDriver from 'pg';
import { loadRootEnv } from '@lessoncloud/db/env';
import {
  GatewayError,
  gatewayConfigFromEnv,
  gatewayQuery,
  rowsToObjects,
  type GatewayConfig,
  type GatewayEnvName,
  type GatewayStatement,
} from '@lessoncloud/db/db-gateway';
import {
  SKIP_TABLES,
  buildInserts,
  groupRequests,
  pgCountQuery,
  pgPageQuery,
  quoteMysql,
  splitSqlStatements,
  toGatewayValue,
  type GatewayValue,
  type MysqlColumn,
} from '@lessoncloud/db/mysql-migration';

const PAGE_ROWS = 2_000;
const FK_OFF: GatewayStatement = { sql: 'SET FOREIGN_KEY_CHECKS = 0' };

// ── Arguments ───────────────────────────────────────────────────────────────
loadRootEnv({ override: false });
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const option = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

const dryRun = flag('dry-run');
const replace = flag('replace');
const createSchema = flag('create-schema');
const upgradeSchema = flag('upgrade-schema');
const only = option('only')
  ?.split(',')
  .map((t) => t.trim())
  .filter(Boolean);
const sourceUrl = option('source-url') ?? process.env.SOURCE_DATABASE_URL;

function die(message: string): never {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

if (!sourceUrl) die('Set SOURCE_DATABASE_URL (or pass --source-url) to the Supabase Postgres URL.');
if (!/^postgres(ql)?:\/\//.test(sourceUrl)) die('The source URL must start with postgresql://');
if (/xxxx|your[-_]?password|aws-0-xx\.|<[^>]*>|\[YOUR-PASSWORD\]/i.test(sourceUrl)) {
  die(
    'SOURCE_DATABASE_URL still contains example text (xxxx, yourpassword, <ref>, [YOUR-PASSWORD]…).\n' +
      '  If .env has the real URL, an old `export` in this terminal is overriding it: run `unset SOURCE_DATABASE_URL`.\n' +
      '  Copy the real one from Supabase > your project > Connect > Session pooler.',
  );
}
try {
  new URL(sourceUrl);
} catch {
  die('SOURCE_DATABASE_URL is not a valid URL. URL-encode special characters in the password.');
}

const base = gatewayConfigFromEnv();
const targetEnv = (option('env') ?? base.env) as GatewayEnvName;
if (targetEnv !== 'prod' && targetEnv !== 'staging') die('--env must be prod or staging');
let target: GatewayConfig = base;
if (targetEnv !== base.env) {
  const secret =
    targetEnv === 'prod'
      ? process.env.DB_GATEWAY_SECRET_PROD
      : process.env.DB_GATEWAY_SECRET_STAGING;
  if (!secret)
    die(`Set DB_GATEWAY_SECRET_${targetEnv.toUpperCase()} in .env to write to ${targetEnv}.`);
  target = { ...base, env: targetEnv, secret };
}
target = { ...target, timeoutMs: 120_000 };
if (targetEnv === 'prod' && !dryRun && !flag('yes')) die('Writing to prod needs --yes.');

/**
 * One Postgres connection, so SET ROLE / row_security apply to every query. The app's Prisma
 * client is MySQL-only now, so the source is read with the plain `pg` driver.
 */
const pgClient = new pgDriver.Client({ connectionString: libpqSsl(sourceUrl) });

/**
 * Supabase's pooler certificate is not in Node's trust store. Keep libpq's meaning of
 * `sslmode=require` (encrypted, certificate not verified), which Prisma used before.
 */
function libpqSsl(url: string): string {
  const u = new URL(url);
  if (!u.searchParams.has('uselibpqcompat') && u.searchParams.get('sslmode') !== 'verify-full')
    u.searchParams.set('uselibpqcompat', 'true');
  if (!u.searchParams.has('sslmode')) u.searchParams.set('sslmode', 'require');
  return u.toString();
}
const connectPg = () => pgClient.connect();
let pgConnected: ReturnType<typeof connectPg> | undefined;
const pg = {
  async $queryRawUnsafe<T = unknown>(sql: string, ...params: unknown[]): Promise<T> {
    await (pgConnected ??= connectPg());
    return (await pgClient.query(sql, params)).rows as T;
  },
  async $executeRawUnsafe(sql: string, ...params: unknown[]): Promise<number> {
    await (pgConnected ??= connectPg());
    return (await pgClient.query(sql, params)).rowCount ?? 0;
  },
  async $disconnect(): Promise<void> {
    if (pgConnected) await pgClient.end().catch(() => undefined);
  },
};
const mysql = (statements: GatewayStatement[], transaction = false) =>
  gatewayQuery(statements, { config: target, transaction });

const sourceHost = (() => {
  const u = new URL(sourceUrl);
  return `${u.username}@${u.hostname}:${u.port || 5432}${u.pathname}`;
})();

async function main() {
  console.log(`Source: ${sourceHost}`);
  console.log(`Target: MySQL ${targetEnv} via ${target.url}`);
  console.log(
    dryRun
      ? 'Mode:   dry run (no writes)\n'
      : `Mode:   ${replace ? 'replace' : 'copy into empty tables'}\n`,
  );

  // ── Source: make sure Row-Level Security cannot hide rows ─────────────────
  const [me] = await pg.$queryRawUnsafe<{ role: string; super: boolean; bypass: boolean }[]>(
    `SELECT current_user AS role, rolsuper AS super, rolbypassrls AS bypass FROM pg_roles WHERE rolname = current_user`,
  );
  if (!me) die('Could not read the current Postgres role.');
  if (!me.super && !me.bypass) {
    const roles = await pg.$queryRawUnsafe<{ rolname: string }[]>(
      `SELECT rolname FROM pg_roles r WHERE (r.rolbypassrls OR r.rolsuper)
         AND pg_has_role(current_user, r.oid, 'MEMBER') ORDER BY (rolname = 'service_role') DESC, rolname`,
    );
    const role = roles[0]?.rolname;
    if (!role) {
      die(
        `Role "${me.role}" is subject to Row-Level Security (FORCE ROW LEVEL SECURITY is on), so it ` +
          'would silently skip rows. Connect as Supabase\'s "postgres" user (Project Settings > Database).',
      );
    }
    await pg.$executeRawUnsafe(`SET ROLE "${role.replace(/"/g, '""')}"`);
    console.log(`Reading as ${me.role}, switched to ${role} to bypass Row-Level Security.`);
  } else {
    console.log(`Reading as ${me.role} (${me.super ? 'superuser' : 'BYPASSRLS'}).`);
  }
  // With row_security off, a query that RLS would filter fails loudly instead of returning fewer rows.
  await pg.$executeRawUnsafe('SET row_security = off');

  const pgCols = await pg.$queryRawUnsafe<
    { table_name: string; column_name: string; data_type: string }[]
  >(
    `SELECT c.table_name, c.column_name, c.data_type
       FROM information_schema.columns c
       JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
      WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      ORDER BY c.table_name, c.ordinal_position`,
  );
  const pgPk = await pg.$queryRawUnsafe<{ table_name: string; column_name: string }[]>(
    `SELECT tc.table_name, k.column_name
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage k
         ON k.constraint_name = tc.constraint_name AND k.table_schema = tc.table_schema AND k.table_name = tc.table_name
      WHERE tc.table_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY'
      ORDER BY tc.table_name, k.ordinal_position`,
  );
  const pgTables = groupBy(
    pgCols,
    (r) => r.table_name,
    (r) => ({ name: r.column_name, dataType: r.data_type }),
  );
  const pkOf = groupBy(
    pgPk,
    (r) => r.table_name,
    (r) => r.column_name,
  );

  // ── Target: schema ───────────────────────────────────────────────────────
  // Older destinations may still contain retired tables. Never copy or replace those rows.
  const schemaSql = readFileSync(resolve(import.meta.dirname, '../cpanel/database/schema.sql'), 'utf8');
  const active = new Set(Array.from(schemaSql.matchAll(/^CREATE TABLE `(\w+)`/gm), (m) => m[1]));
  if (!active.size) die('No app tables found in schema.sql');
  let myTables = await readMysqlColumns();
  const appTables = [...myTables.keys()].filter((t) => active.has(t));
  if (appTables.length === 0) {
    if (!createSchema && !dryRun) {
      die('MySQL has no app tables. Rerun with --create-schema to create them first.');
    }
    const ddl = splitSqlStatements(schemaSql);
    if (dryRun) {
      console.log(
        `Would create the schema: ${ddl.length} statements from cpanel/database/schema.sql.`,
      );
    } else {
      process.stdout.write(`Creating schema (${ddl.length} statements)… `);
      for (let i = 0; i < ddl.length; i += 25) {
        await mysql(ddl.slice(i, i + 25).map((sql) => ({ sql })));
      }
      console.log('done.');
      myTables = await readMysqlColumns();
    }
  } else if (createSchema) {
    console.log(`MySQL already has ${appTables.length} app tables; --create-schema skipped.`);
  }

  if (upgradeSchema && appTables.length > 0) {
    const upgrades = splitSqlStatements(
      readFileSync(resolve(import.meta.dirname, '../cpanel/database/upgrades.sql'), 'utf8'),
    );
    if (dryRun) console.log(`Would apply ${upgrades.length} schema upgrades.`);
    else {
      await mysql(upgrades.map((sql) => ({ sql })));
      console.log(`Applied ${upgrades.length} schema upgrades.`);
      myTables = await readMysqlColumns();
    }
  }

  // ── Plan ─────────────────────────────────────────────────────────────────
  // A dry run before --create-schema has nothing to compare against: assume the MySQL schema
  // mirrors Postgres, which packages/db/prisma/schema.prisma (the MySQL schema) does.
  const schemaReady = [...myTables.keys()].some((t) => active.has(t));
  const sourceNames = [...pgTables.keys()].filter((t) => !SKIP_TABLES.has(t));
  const skippedSource = sourceNames.filter((t) => !active.has(t) || (schemaReady && !myTables.has(t)));
  if (skippedSource.length)
    console.warn(`! Outside the target schema, not copied: ${skippedSource.join(', ')}`);

  let tables = sourceNames.filter((t) => active.has(t) && (!schemaReady || myTables.has(t)));
  if (only) {
    const unknown = only.filter((t) => !tables.includes(t));
    if (unknown.length) die(`--only names tables that cannot be copied: ${unknown.join(', ')}`);
    tables = tables.filter((t) => only.includes(t));
  }

  const plans = tables.map((table) => {
    const source = pgTables.get(table)!;
    const dest = myTables.get(table);
    if (!dest) {
      return {
        table,
        columns: source.map((pg) => ({ pg, my: { name: pg.name, dataType: '', nullable: true } })),
      };
    }
    const destByName = new Map(dest.map((c) => [c.name, c]));
    const sourceNamesSet = new Set(source.map((c) => c.name));
    const dropped = source.filter((c) => !destByName.has(c.name)).map((c) => c.name);
    const missing = dest
      .filter((c) => !sourceNamesSet.has(c.name) && !c.nullable)
      .map((c) => c.name);
    if (dropped.length)
      die(`${table}: columns only in Postgres would be lost: ${dropped.join(', ')}`);
    if (missing.length) {
      console.warn(
        `! ${table}: MySQL columns not in Postgres, left to their defaults: ${missing.join(', ')}`,
      );
    }
    return { table, columns: source.map((pg) => ({ pg, my: destByName.get(pg.name)! })) };
  });

  // ── Target must be empty unless --replace ────────────────────────────────
  if (schemaReady) {
    const counts = await countMysql(tables);
    const filled = tables.filter((t) => (counts.get(t) ?? 0) > 0);
    if (filled.length && !replace) {
      die(
        `These MySQL tables already have rows: ${filled.map((t) => `${t} (${counts.get(t)})`).join(', ')}.\n` +
          '  Rerun with --replace to delete them first.',
      );
    }
    if (filled.length && replace) {
      if (dryRun) {
        console.log(`Would delete existing rows in: ${filled.join(', ')}`);
      } else {
        const deletes = filled.map((t) => ({ sql: `DELETE FROM ${quoteMysql(t)}` }));
        for (const request of groupRequests(deletes, [FK_OFF])) await mysql(request, true);
        console.log(`Deleted existing rows in ${filled.length} tables.`);
      }
    }
  }

  // ── Copy ─────────────────────────────────────────────────────────────────
  const summary: { table: string; source: number; target: number | null }[] = [];
  for (const plan of plans) {
    const [count] = await pg.$queryRawUnsafe<{ n: string }[]>(pgCountQuery(plan.table));
    const total = Number(count?.n ?? 0);
    const pk = pkOf.get(plan.table) ?? [];
    const insertColumns = plan.columns.map((c) => ({
      name: c.pg.name,
      base64: c.pg.dataType.toLowerCase() === 'bytea',
    }));
    process.stdout.write(`${plan.table.padEnd(36)} ${String(total).padStart(8)} rows `);

    let copied = 0;
    for (let offset = 0; offset < total; offset += PAGE_ROWS) {
      const page = await pg.$queryRawUnsafe<Record<string, unknown>[]>(
        pgPageQuery(
          plan.table,
          plan.columns.map((c) => c.pg),
          pk,
          PAGE_ROWS,
          offset,
        ),
      );
      const rows: GatewayValue[][] = page.map((row) =>
        plan.columns.map((c) => toGatewayValue(row[c.pg.name], c.pg, c.my)),
      );
      copied += rows.length;
      if (!dryRun && rows.length) {
        for (const request of groupRequests(buildInserts(plan.table, insertColumns, rows), [
          FK_OFF,
        ])) {
          try {
            await mysql(request, true);
          } catch (error) {
            console.log('');
            describeGatewayError(error, plan.table);
            throw error;
          }
        }
      }
      process.stdout.write('.');
    }
    if (copied !== total) die(`${plan.table}: read ${copied} rows but count(*) said ${total}.`);
    console.log(dryRun ? ' read' : ' copied');
    summary.push({ table: plan.table, source: total, target: null });
  }

  // ── Verify ───────────────────────────────────────────────────────────────
  if (dryRun) {
    const rows = summary.reduce((sum, s) => sum + s.source, 0);
    console.log(
      `\nDry run OK: ${summary.length} tables, ${rows} rows read and converted. Nothing was written.`,
    );
    await copySignInData(true);
    return;
  }
  const after = await countMysql(summary.map((s) => s.table));
  let mismatches = 0;
  for (const s of summary) {
    s.target = after.get(s.table) ?? 0;
    if (s.target !== s.source) {
      mismatches++;
      console.error(`✗ ${s.table}: Postgres ${s.source}, MySQL ${s.target}`);
    }
  }
  const rows = summary.reduce((sum, s) => sum + s.source, 0);
  if (mismatches) die(`${mismatches} tables have different row counts.`);
  await copySignInData();
  console.log(
    `\n✓ ${summary.length} tables, ${rows} rows copied to MySQL ${targetEnv}. Row counts match.`,
  );
}

// ── Helpers ─────────────────────────────────────────────────────────────────
function groupBy<T, V>(rows: T[], key: (r: T) => string, value: (r: T) => V): Map<string, V[]> {
  const map = new Map<string, V[]>();
  for (const row of rows) {
    const k = key(row);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(value(row));
  }
  return map;
}

async function readMysqlColumns(): Promise<Map<string, MysqlColumn[]>> {
  const [result] = await mysql([
    {
      sql: `SELECT TABLE_NAME AS t, COLUMN_NAME AS c, DATA_TYPE AS type, IS_NULLABLE AS nullable, EXTRA AS extra
              FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
             ORDER BY TABLE_NAME, ORDINAL_POSITION`,
    },
  ]);
  const rows = rowsToObjects<{
    t: string;
    c: string;
    type: string;
    nullable: string;
    extra: string;
  }>(result!);
  return groupBy(
    rows.filter((r) => !/GENERATED/i.test(r.extra ?? '')),
    (r) => r.t,
    (r) => ({ name: r.c, dataType: r.type, nullable: r.nullable === 'YES' }),
  );
}

async function countMysql(tables: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (let i = 0; i < tables.length; i += 100) {
    const chunk = tables.slice(i, i + 100);
    const results = await mysql(
      chunk.map((t) => ({ sql: `SELECT COUNT(*) AS n FROM ${quoteMysql(t)}` })),
    );
    chunk.forEach((t, j) =>
      counts.set(t, Number(rowsToObjects<{ n: string }>(results[j]!)[0]?.n ?? 0)),
    );
  }
  return counts;
}

function describeGatewayError(error: unknown, table: string) {
  if (!(error instanceof GatewayError)) return;
  const body = error.body;
  console.error(`✗ ${table}: ${error.code}${body?.code ? ` (MySQL ${body.code})` : ''}`);
  if (body?.message) console.error(`  ${body.message}`);
  console.error('  Nothing from this request was written (each request is one transaction).');
  console.error('  Fix the cause, then rerun with --replace.');
}

main()
  .catch((error) => {
    if (error instanceof GatewayError) {
      console.error(`\n✗ ${error.message}`);
    } else if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH/.test(String(error))) {
      console.error(
        `\n✗ Cannot reach ${sourceHost}. Check the host and port in SOURCE_DATABASE_URL ` +
          '(Supabase > Connect > Session pooler, port 5432) and your internet connection.',
      );
    } else if (/password authentication|Tenant or user not found/i.test(String(error))) {
      console.error('\n✗ Supabase rejected the user or password in SOURCE_DATABASE_URL.');
      console.error(
        '  URL-encode special characters in the password (@ -> %40, # -> %23, / -> %2F).',
      );
    } else {
      console.error(error);
    }
    process.exitCode = 1;
  })
  .finally(() => pg.$disconnect());

/**
 * Moves sign-in out of Supabase Auth. Only fills users that have no local password / Google id
 * yet, so a rerun never overwrites a password changed after the move.
 */
async function copySignInData(dry = false) {
  const accounts = await pg.$queryRawUnsafe<
    { id: string; password: string | null; google: string | null }[]
  >(
    `SELECT u.id::text AS id, u.encrypted_password AS password,
            (SELECT i.provider_id FROM auth.identities i
              WHERE i.user_id = u.id AND i.provider = 'google' LIMIT 1) AS google
       FROM auth.users u`,
  );
  const statements: GatewayStatement[] = [];
  for (const a of accounts) {
    if (a.password && /^\$2[aby]\$/.test(a.password))
      statements.push({
        sql: 'UPDATE users SET password_hash = ? WHERE supabase_id = ? AND password_hash IS NULL',
        params: [a.password, a.id],
      });
    if (a.google)
      statements.push({
        sql: 'UPDATE users SET google_id = ? WHERE supabase_id = ? AND google_id IS NULL',
        params: [a.google, a.id],
      });
  }
  const passwords = accounts.filter((a) => a.password).length;
  const google = accounts.filter((a) => a.google).length;
  const counts = `${passwords} password hashes, ${google} Google ids (${accounts.length} Supabase accounts)`;
  if (dry) {
    console.log(`Would move sign-in from Supabase Auth: ${counts}.`);
    return;
  }
  for (let i = 0; i < statements.length; i += 100) await mysql(statements.slice(i, i + 100), true);
  console.log(`✓ Sign-in moved from Supabase Auth: ${counts}.`);
}
