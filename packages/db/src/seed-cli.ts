/**
 * CLI entry point for `pnpm db:seed`.
 *
 * The root .env is loaded *before* the seed module is imported: Prisma clients are
 * constructed at module-evaluation time and would otherwise see no
 * DB_GATEWAY_* settings (ESM imports are hoisted, so the order here matters).
 */
import { loadRootEnv } from './env';

loadRootEnv();

import('./seed')
  .then(async ({ runSeed, printSummary }) => printSummary(await runSeed()))
  .catch((error: unknown) => {
    console.error('[seed] failed:', error);
    process.exitCode = 1;
  });
