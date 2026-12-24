# LessonCloud database gateway

GoDaddy blocks MySQL's port 3306 from outside (checked 21 Dec 2026: `nc` to 118.139.180.214:3306 times
out), and Vercel's IPs change anyway. So the app does not connect to MySQL directly. It sends SQL over
HTTPS to one PHP file on cPanel, which runs it next to the database and returns the rows.

This is not a backend: the gateway has no app logic. It checks the signature, runs prepared
statements, and returns results. It follows the same pattern as the ApexDevs gateway on the same
server, with LessonCloud's own secrets, config path and database.

```
Vercel (Next.js) --HTTPS, HMAC-signed--> cenminds.com/lessoncloud/db/index.php --localhost--> MySQL
```

## Files

| Path in repo                           | Goes to on cPanel                                                        |
| -------------------------------------- | ------------------------------------------------------------------------ |
| `public/index.php`, `public/jobs.php`, `public/.htaccess` | `public_html/cenminds.com/lessoncloud/db/`            |
| `private/config.sample.php`            | copy to `/home/uyiye584ggwi/lessoncloud-gateway/config.php` and fill in  |
| `private/schema.sql`                   | run once per database in phpMyAdmin (nonce table)                        |
| `../database/schema.sql`           | run once per database in phpMyAdmin, before the nonce table (app tables) |

The config path is set near the top of `index.php`
(`dirname(__DIR__, 4) . '/lessoncloud-gateway/config.php'`). Change it there if you upload elsewhere.

Keep a filled copy locally as `private/config.php`: it is git-ignored. Never put real values in
`config.sample.php`, which is committed.

## What is on the server

This cPanel account has no database-name prefix.

| Environment | Database     | MySQL user    | Used by                           |
| ----------- | ------------ | ------------- | --------------------------------- |
| `prod`      | `lc_app`     | `lc_app_rw`   | Vercel Production                 |
| `staging`   | `lc_staging` | `lc_stage_rw` | Vercel Preview, local development |

`lc_app` also has `lc_app_ro` and `lc_jobs`; the gateway does not use them.

## Set up

1. **PHP.** cPanel > MultiPHP Manager: PHP 8.1 or newer for cenminds.com, with `pdo_mysql` enabled
   (Select PHP Version > Extensions).
2. **Domain and HTTPS.** `cenminds.com` uses GoDaddy DNS (`ns55`/`ns56.domaincontrol.com`). Its `@`
   A record must be the cPanel server, `118.139.180.214`, and the domain must exist in cPanel with
   document root `public_html/cenminds.com`. Then run cPanel > SSL/TLS Status > Run AutoSSL. The
   gateway refuses plain HTTP, and Vercel refuses a self-signed certificate.
   Until then the same files answer at `https://apexcareerbd.com/cenminds.com/lessoncloud/db/index.php`.
3. **Upload.** `public/index.php`, `public/jobs.php` and `public/.htaccess` to `public_html/cenminds.com/lessoncloud/db/`.
4. **Secrets.** One per environment: `openssl rand -hex 32` on your Mac, or
   `php -r 'echo bin2hex(random_bytes(32)), "\n";'` in cPanel > Terminal. Don't reuse the ApexDevs secret.
5. **Config.** Copy `private/config.sample.php` to `/home/uyiye584ggwi/lessoncloud-gateway/config.php`.
   Paste each environment's secret and its own user's password (`lc_app_rw` for prod,
   `lc_stage_rw` for staging), and a separate `jobs_token` for each environment (see
   [Worker endpoint](#worker-endpoint-jobsphp)). After saving, reload File Manager and check the size is not 0 B.
6. **Tables.** phpMyAdmin > `lc_staging` > SQL: paste `../database/schema.sql` (36 app tables),
   then `private/schema.sql` (`_gateway_nonces`). Repeat for `lc_app` once staging works.
7. **Vercel.** Project > Settings > Environment Variables (server only, never `NEXT_PUBLIC_`):
   - `DB_GATEWAY_URL` = `https://cenminds.com/lessoncloud/db/index.php`
   - `DB_GATEWAY_ENV` = `prod` for Production, `staging` for Preview and Development
   - `DB_GATEWAY_SECRET` = the matching secret from step 5
8. **Check.** From the repo, with the same three variables in `.env`:
   `npm run db:gateway:check` (staging), or `npm run db:gateway:check all` with `DB_GATEWAY_SECRET_PROD`
   also set. It prints the database, user, whether the nonce table exists and how many app tables
   there are, and a hint for each error code.

Remote MySQL in cPanel can stay empty.

## Protocol

`POST` with a JSON body:

```json
{
  "statements": [{ "sql": "SELECT id, title FROM lessons WHERE owner_id = ?", "params": ["..."] }],
  "transaction": false
}
```

Headers:

| Header                | Value                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| `X-Gateway-Env`       | `prod` or `staging`                                                                                        |
| `X-Gateway-Timestamp` | Unix seconds, within 60 s of the server clock                                                              |
| `X-Gateway-Nonce`     | 16 to 64 characters of `A-Z a-z 0-9 _ -`, new for every request                                            |
| `X-Gateway-Signature` | hex HMAC-SHA256 of `env + "\n" + timestamp + "\n" + nonce + "\n" + sha256hex(body)` with that env's secret |

Success:

```json
{
  "ok": true,
  "results": [
    {
      "columns": [
        { "name": "id", "type": "LONG", "flags": ["not_null", "primary_key"], "len": 11 }
      ],
      "rows": [[1, "Cells"]],
      "affectedRows": 0,
      "insertId": null
    },
    { "affectedRows": 1, "insertId": "42" }
  ]
}
```

- Rows are lists in column order, so two columns with the same name don't overwrite each other.
  Pair them with `columns` to build objects.
- `type` is the MySQL type (`LONG`, `LONGLONG`, `NEWDECIMAL`, `DATETIME`, `BLOB` for TEXT/JSON, ...).
  `BIGINT` values and `COUNT(*)` come back as strings so JavaScript doesn't lose precision. Decimals
  are strings too. Datetimes are UTC strings like `2026-12-21 09:00:00.123`.
- Params: `null`, booleans (sent as 1/0), integers, strings, and objects or arrays (stored as JSON
  text). Send dates as `YYYY-MM-DD HH:MM:SS` in UTC and big integers as strings.
- With `"transaction": true`, all statements commit together, or none do if one fails.

Failure: `{"ok": false, "error": "<code>", ...}`

| HTTP            | `error`                                                         | Meaning                                                                                         |
| --------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 400             | `query_failed`                                                  | MySQL error. Also has `statementIndex`, `sqlState`, `code` (e.g. 1062 duplicate) and `message`. |
| 400             | `invalid_json`, `invalid_statements`, `invalid_statement`       | Malformed request (1 to 100 statements)                                                         |
| 401             | `unknown_env`, `bad_signature`, `bad_nonce`, `replayed_request` | Authentication failed                                                                           |
| 401             | `stale_or_missing_timestamp`                                    | Clock off by more than 60 s. `serverTime` gives the server's clock.                             |
| 403 / 405 / 413 | `https_required` / `method_not_allowed` / `body_too_large`      | Plain HTTP, not POST, body over 8 MB                                                            |
| 500 / 503       | `gateway_not_configured` / `database_unavailable`               | Config missing or MySQL down. Safe to retry with a new nonce.                                   |

## Worker endpoint (`jobs.php`)

Leo (and Mig, through Leo) never gets the SQL secret. It uses `jobs.php`, which runs only four
fixed actions on the `jobs` table and copies results onto `learning_tasks`, the row the browser polls.

`POST` JSON with these headers:

| Header          | Value                                         |
| --------------- | --------------------------------------------- |
| `X-Jobs-Env`    | `prod` or `staging`                           |
| `Authorization` | `Bearer <jobs_token>` for that env in config  |

| `action`   | Body                                                   | Does                                                                                                                                                                                                                 |
| ---------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claim`    | `queues` (default `["learning"]`), `worker`            | Takes the oldest `queued` job, marks it `active` and counts the attempt. Returns `job: null` when there is nothing to do. For a learning task it includes `task` (`kind`, `input`, `ownerId`) and marks the task `active`. Jobs whose task was cancelled or expired are closed and skipped. Jobs silent for 10 minutes go back to the queue, or fail when no attempts are left. |
| `progress` | `id`, optional `progress` object, optional `events` (up to 100) | Saves `learning_tasks.progress`, appends `events` to `learning_agent_events` for `agent_turn` runs, and refreshes `updated_at` so the run isn't expired as abandoned (two hours idle). Returns `cancelled: true` if the teacher stopped it: drop the work. Send one at least every 5 minutes on long jobs: a job silent for 10 minutes is treated as crashed. |
| `complete` | `id`, `result` object                                  | Job `completed` with the result; the learning task gets `completed` and the same `result`.                                                                                                                         |
| `fail`     | `id`, `error`, optional `retry: true`                  | With `retry` and attempts left: back to `queued`. Otherwise job and task `failed` with `error` (cut to 191 characters).                                                                                            |

`progress`, `complete` and `fail` answer `409 job_not_active` if the job is no longer `active` (for
example the teacher cancelled it). Other errors: `401 unknown_env` / `bad_token`, `400 invalid_*` /
`unknown_action`, `404 job_not_found`, `500 query_failed`, `503 database_unavailable`.

```sh
curl -s https://cenminds.com/lessoncloud/db/jobs.php \
  -H 'X-Jobs-Env: staging' -H "Authorization: Bearer $LC_JOBS_TOKEN" \
  -d '{"action":"claim","queues":["learning"],"worker":"leo"}'
```

A claim is optimistic (`UPDATE ... WHERE status = 'queued'`), so two workers polling at once never
get the same job. Nothing here requeues a job whose worker died mid-run; that is the cron's job (not
built yet). Optional `jobs_db_user` / `jobs_db_password` in an env's config make `jobs.php` connect
as a narrower MySQL user such as `lc_jobs` (it needs SELECT/UPDATE on `jobs` and `learning_tasks`
and INSERT on `learning_agent_events`).

## Calling it from Next.js (server code only)

Use `packages/db/src/db-gateway.ts`. It reads the three `DB_GATEWAY_*` variables, signs each request,
retries `database_unavailable` once with a new nonce, and throws `GatewayError` with the gateway's
error code.

```ts
import { gatewayQuery, rowsToObjects } from '@/server/db-gateway';

const [lessons] = await gatewayQuery([
  { sql: 'SELECT id, title FROM lessons WHERE owner_id = ?', params: [ownerId] },
]);
const rows = rowsToObjects<{ id: string; title: string }>(lessons!);
```

Pass `{ transaction: true }` as the second argument to commit several statements together.

## Existing 73-table installations

Deploy the reduced app first. Older tables can remain in place. To clean up, back up the
database, pause writes and run [review-retired.sql](../database/review-retired.sql) in phpMyAdmin
on staging first (MariaDB 10.2+ or MySQL 8+). This query only reports counts. If all 37 tables
are empty, it also prints cleanup statements in dependency order. Review them before running
them separately while writes remain paused. If any table contains data, preserve it for review.
The normal upgrade script never drops tables.

## Moving data from Supabase

`npm run db:migrate:mysql` (`scripts/migrate-supabase-to-mysql.mts`) reads matching app tables in Supabase's
`public` schema and writes it to MySQL through this gateway. Run it from your Mac with the
`DB_GATEWAY_*` variables in `.env`.

1. **Source URL.** Supabase > Project Settings > Database > Connection string, as the `postgres`
   user. Use the direct connection or the **session** pooler (port 5432); the direct host is IPv6-only,
   so on an IPv4 network use the session pooler. Never use the app's `void_app` role: every tenant
   table has `FORCE ROW LEVEL SECURITY`, which would hide rows. The script refuses a role that
   cannot bypass RLS.
2. **Stop writes.** Put the app in maintenance or stop it. Rows written to Supabase after a table has
   been copied are not picked up.
3. **Dry run.** Reads and converts everything, writes nothing:
   ```sh
   export SOURCE_DATABASE_URL='postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres'
   npm run db:migrate:mysql --dry-run
   ```
4. **Staging.** `npm run db:migrate:mysql --create-schema` creates the app tables in `lc_staging` if it
   has none, copies every table, then compares row counts. Check the app against staging.
5. **Prod.** `npm run db:migrate:mysql --env prod --create-schema --yes` (needs `DB_GATEWAY_SECRET_PROD`).

The script stops if a target table already has rows. Rerun with `--replace` to delete them first;
`--only users,tenants` limits a run to some tables. `--upgrade-schema` applies
`cpanel/database/upgrades.sql` to a database created from an older `schema.sql`. Each request is one
transaction, so a failed batch writes nothing.

After the row-count check, the script also copies sign-in data out of Supabase Auth: bcrypt password
hashes from `auth.users` into `users.password_hash`, and Google ids from `auth.identities` into
`users.google_id`, matched on `users.supabase_id` and only where the MySQL value is empty. A dry run
reports how many it would copy.

Postgres functions, triggers (such as the one that keeps published lesson releases immutable) and
RLS policies are not copied. MySQL has no RLS: the app scopes tenant queries itself (see
`packages/db/src/client.ts`), so raw SQL must always filter by `tenant_id`.

## How the app uses this gateway

The Next.js app talks to MySQL only through this gateway. `packages/db/src/gateway-adapter.ts` is a Prisma
driver adapter that sends each statement as one signed request, so the existing Prisma code keeps
working. Limits that follow from that:

- **No real transactions.** `prisma.$transaction` runs its statements one by one, each committed on
  its own; a failure halfway leaves the earlier writes in place, and there are no row locks.
- **Latency.** Every query is an HTTPS round trip (150-400 ms measured from a Mac).
- **Tenant isolation is app code.** `withTenant` adds `tenant_id` to every Prisma query on a tenant
  table and refuses writes for another tenant. Raw SQL bypasses this.

## Security notes

- Whoever holds a secret can run any SQL as that environment's MySQL user (`lc_app_rw` or
  `lc_stage_rw`). Treat it
  like the database password: server-side only, different per environment, rotate it if it leaks.
- Statements always run as real prepared statements, one per call, so a `;` can't chain a second
  query. Always pass values through `params`, never by building SQL strings.
- A signature is valid for 60 seconds and each nonce works once, so a captured request can't be replayed.
- `.htaccess` refuses plain HTTP and blocks every file except `index.php` and `jobs.php`.
- The jobs token can claim and finish jobs and read task inputs in that environment, but cannot run SQL.
  Rotate it if a worker PC is lost.
- One HTTPS round trip per call: batch statements that belong together into one request.
