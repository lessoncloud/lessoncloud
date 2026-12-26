/**
 * Gives the first administrator access to the admin portal (apps/admin-app).
 *
 *   npm run admin:bootstrap -- --email person@example.com
 *   npm run admin:bootstrap -- --email person@example.com --user-id <account id>
 *
 * Works on the database that DB_GATEWAY_* points to, and only until one administrator has set up
 * an authenticator. After that, access is given inside the portal.
 */
import { randomUUID } from 'node:crypto';
import { loadRootEnv } from '@lessoncloud/db/env';

loadRootEnv();
const { gatewayQuery, rowsToObjects } = await import('@lessoncloud/db/db-gateway');

const option = (...names: string[]) => {
  const at = process.argv.findIndex((value) => names.includes(value));
  return at >= 0 ? process.argv[at + 1]?.trim() : undefined;
};
const email = option('--email', '--confirm-email')?.toLowerCase();
const userId = option('--user-id');

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}
if (!email?.includes('@') || (userId && !/^[a-f0-9-]{36}$/i.test(userId)))
  stop('Usage: npm run admin:bootstrap -- --email <account email> [--user-id <account id>]');

const [found] = await gatewayQuery([
  {
    sql: `SELECT u.id, u.full_name AS name, t.name AS workspace FROM users u JOIN tenants t ON t.id = u.tenant_id
           WHERE u.email = ? AND u.status = 'active' AND t.status = 'active' ORDER BY u.created_at`,
    params: [email],
  },
]);
const accounts = rowsToObjects<{ id: string; name: string; workspace: string }>(found!);
const matches = userId ? accounts.filter((account) => account.id === userId) : accounts;
if (!matches.length)
  stop(`No active account matches on the ${process.env.DB_GATEWAY_ENV} database. Sign up in LessonCloud first.`);
if (matches.length > 1)
  stop(
    `That email has several accounts. Run again with --user-id and one of these:\n${matches
      .map((account) => `  ${account.id}  ${account.name}, ${account.workspace}`)
      .join('\n')}`,
  );
const account = matches[0]!;

// One transaction: the event is written only while nobody is set up, and access requires the event.
const eventId = randomUUID();
const [event] = await gatewayQuery(
  [
    {
      sql: `INSERT INTO platform_events (id, actor_id, action, target_id, details, created_at)
            SELECT ?, u.id, 'platform.bootstrap', u.id, '{}', UTC_TIMESTAMP(3) FROM users u
             WHERE u.id = ? AND NOT EXISTS (SELECT 1 FROM platform_access a
               WHERE a.role = 'PlatformAdmin' AND a.revoked_at IS NULL AND a.secret_cipher IS NOT NULL)`,
      params: [eventId, account.id],
    },
    {
      sql: `INSERT INTO platform_access (user_id, role, recovery_hashes, created_at, updated_at)
            SELECT ?, 'PlatformAdmin', '[]', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3) FROM platform_events WHERE id = ?
            ON DUPLICATE KEY UPDATE role = 'PlatformAdmin', revoked_at = NULL, secret_cipher = NULL,
              pending_cipher = NULL, recovery_hashes = '[]', updated_at = UTC_TIMESTAMP(3)`,
      params: [account.id, eventId],
    },
  ],
  { transaction: true },
);
if (!event?.affectedRows)
  stop('An administrator is already set up. Give access from Accounts in the admin portal instead.');
console.log(
  `${account.name} (${account.workspace}) can now open the admin portal on the ${process.env.DB_GATEWAY_ENV} database.\n` +
    'They have 72 hours to sign in there and set up an authenticator.',
);
