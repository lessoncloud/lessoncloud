# LessonCloud MySQL extensions

Install `cpanel/database/lessoncloud-extensions.sql` after the base schema and before deploying the application. Use the signed gateway configured for the intended environment. Keep credentials outside the repository.

Run `node_modules/.bin/tsx scripts/migrate-lesson-extensions.mts` for a read-only check. The script prints the configured environment and aggregate counts. The matching flag `--apply-staging` or `--apply-prod` enables missing-row inserts for that environment only. Pause older writers during cutover. Compare the source and migrated counts and check that differences are zero before enabling the new application. The script leaves existing destination rows intact, so investigate any discrepancies before proceeding. It cannot reconcile changes made by older writers after cutover.

## Data ownership

- The original source and draft JSON remain intact. A scene shares its source ID. Model references are limited to the same owner and tenant. Draft objectives use zero-based display order and allow null Bloom levels on historical lessons. Published snapshots remain unchanged.
- Prisma's MySQL gateway adapter batches supported parent writes and their dependent rows in a single signed transaction. The dependent tables use parameterized SQL. Check the adapter integration tests when upgrading Prisma or changing write paths. Direct SQL imports outside the adapter bypass synchronization.
- New users receive the Free subscription and one grant. Migrated users receive an opening entry equal to their stored balance or the Free default of 20,000 when absent. Latest transaction ID determines the current balance. Renewals lock the user and top up once per UTC month to the active plan allowance. The first grant counts for Free. Upgrades can top up once to a higher tier, and downgrades preserve remaining tokens. Staff review plan requests in Admin feedback, confirm payment separately, then use Accounts → Change plan. Manual access stays active until changed. No card charges are automated. Regional settings and renewed balances also update the legacy profile for compatibility.
- The wizard reads category names and ordering from MySQL and falls back to the bundled taxonomy. Keep IDs aligned with the shared schema. The lesson definition retains the selected category pair.
- Use the same base schema and extension SQL for disposable test databases. Run `node_modules/.bin/tsx --test packages/db/src/extension-write.test.ts apps/web/lib/free-credits.test.ts` for the offline gateway and credit tests.
