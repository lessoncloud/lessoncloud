/**
 * Check the cPanel MySQL gateway end to end: signing, database login, nonce table, app tables.
 *
 *   npm run db:gateway:check            # uses DB_GATEWAY_ENV (staging locally)
 *   npm run db:gateway:check prod       # uses DB_GATEWAY_SECRET_PROD
 *   npm run db:gateway:check all        # both
 *
 * Read-only: it runs SELECTs only. Exits non-zero if any environment fails.
 */
import { loadRootEnv } from '@lessoncloud/db/env';
import {
  GatewayError,
  gatewayConfigFromEnv,
  gatewayQuery,
  rowsToObjects,
  type GatewayConfig,
  type GatewayEnvName,
} from '@lessoncloud/db/db-gateway';

const HINTS: Record<string, string> = {
  unknown_env:
    'config.php has no entry for this env, or its secret is under 32 chars. Re-save config.php on cPanel.',
  bad_signature: 'The secret here does not match envs.<env>.secret in config.php.',
  stale_or_missing_timestamp: 'This machine clock is more than 60 s off the server.',
  database_unavailable:
    'PHP could not log in to MySQL, or _gateway_nonces is missing. See db/error_log on cPanel.',
  gateway_not_configured:
    'config.php was not found at /home/<user>/lessoncloud-gateway/config.php.',
  gateway_unreachable:
    'No usable response: DNS, TLS, network, or the host blocking the request (see detail above).',
};

loadRootEnv({ override: false });
const base = gatewayConfigFromEnv();
const arg = process.argv[2];
const targets: GatewayEnvName[] =
  arg === 'all' ? ['staging', 'prod'] : arg === 'prod' || arg === 'staging' ? [arg] : [base.env];

function configFor(env: GatewayEnvName): GatewayConfig {
  if (env === base.env) return base;
  const secret =
    env === 'prod' ? process.env.DB_GATEWAY_SECRET_PROD : process.env.DB_GATEWAY_SECRET_STAGING;
  if (!secret)
    throw new Error(`Set DB_GATEWAY_SECRET_${env.toUpperCase()} to check ${env} from here.`);
  return { ...base, env, secret };
}

let failed = false;
for (const env of targets) {
  const started = Date.now();
  try {
    const [who, nonce, tables] = await gatewayQuery(
      [
        { sql: 'SELECT DATABASE() AS db, CURRENT_USER() AS user, VERSION() AS version' },
        {
          sql: "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = '_gateway_nonces'",
        },
        {
          sql: "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_name <> '_gateway_nonces'",
        },
      ],
      { config: configFor(env) },
    );
    if (!who || !nonce || !tables)
      throw new Error('Gateway returned fewer results than statements');
    const info = rowsToObjects<{ db: string; user: string; version: string }>(who)[0];
    const appTables = Number(rowsToObjects<{ n: string }>(tables)[0]?.n ?? 0);
    console.log(
      JSON.stringify({
        env,
        ok: true,
        ms: Date.now() - started,
        ...info,
        nonceTable: Number(rowsToObjects<{ n: string }>(nonce)[0]?.n ?? 0) === 1,
        appTables,
      }),
    );
    if (appTables === 0) {
      console.warn(`  ${env}: no app tables yet. Run cpanel/database/schema.sql in phpMyAdmin.`);
    }
  } catch (error) {
    failed = true;
    const code = error instanceof GatewayError ? error.code : 'error';
    console.error(
      JSON.stringify({ env, ok: false, error: code, detail: (error as Error).message }),
    );
    if (HINTS[code]) console.error(`  ${env}: ${HINTS[code]}`);
  }
}
process.exitCode = failed ? 1 : 0;
