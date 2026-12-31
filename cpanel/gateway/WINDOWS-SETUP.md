# Task: run the LessonCloud database gateway on this Windows PC

You are setting up the LessonCloud database gateway on this Windows machine. The gateway is two PHP
files (`index.php`, `jobs.php`). It receives HMAC-signed SQL over HTTPS and runs it against a local
MySQL database. MySQL Server is already installed here. The finished gateway must answer at an
`https://` address, because the LessonCloud app refuses plain-HTTP gateway URLs.

Work in PowerShell. Check each step's result before moving on. If a step fails and you cannot fix it,
stop and report what failed, with the error text.

## Rules

- **Never print or echo a password, secret or token** in your output or logs. Write them only into
  `config.php`, and tell the user where to read them.
- Do not reuse secrets or passwords from any other server. Generate new ones.
- Ask the user for the MySQL `root` password. Do not guess it and do not reset it.
- Do not change MySQL's port or open any firewall port. The tunnel in step 6 connects out, so no
  inbound port is needed.
- Do not edit `index.php` or `jobs.php`.

## Inputs you need

The gateway files come from the LessonCloud repository:

- `cpanel/gateway/public/index.php`
- `cpanel/gateway/public/jobs.php`
- `cpanel/gateway/private/config.sample.php`
- `cpanel/gateway/private/schema.sql` (the nonce table)
- `cpanel/database/schema.sql` (the app tables)

If the repository is not on this PC, ask the user where these files are.

## Step 1: Install PHP 8.1 or newer with pdo_mysql

1. If `php -v` already shows 8.1 or newer, skip to item 3.
2. Install PHP: `winget install PHP.PHP.8.3`. If winget has no PHP package, download the
   "VS16 x64 Thread Safe" zip from https://windows.php.net/download, unzip it to `C:\php`, and add
   `C:\php` to the user's PATH.
3. Find the PHP folder (`(Get-Command php).Source`). If it has no `php.ini`, copy
   `php.ini-production` to `php.ini`.
4. In `php.ini`, make sure these lines are present and not commented out with a leading `;`:
   ```
   extension_dir = "ext"
   extension=pdo_mysql
   ```
5. Check: open a new PowerShell window, run `php -m`, and confirm `pdo_mysql` is listed.

## Step 2: Create the database and user

1. Find the MySQL client. It is usually `C:\Program Files\MySQL\MySQL Server <version>\bin\mysql.exe`.
   Use the full path if `mysql` is not on PATH.
2. Generate a password for the app user:
   `php -r "echo bin2hex(random_bytes(16));"`. Keep it in a variable and don't print it.
3. Log in as root and run:
   ```sql
   CREATE DATABASE IF NOT EXISTS lc_staging CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER IF NOT EXISTS 'lc_stage_rw'@'localhost' IDENTIFIED BY '<generated password>';
   GRANT SELECT, INSERT, UPDATE, DELETE ON lc_staging.* TO 'lc_stage_rw'@'localhost';
   ```
   Never give this user more than that, or rights on `lc_audit`: the protected audit copy (migration 18, run after
   the tables are loaded) depends on it.
4. Load the tables as root, in this order. Use `cmd /c` so the `<` redirect works:
   ```
   cmd /c "mysql -u root -p lc_staging < <repo>\cpanel\database\schema.sql"
   cmd /c "mysql -u root -p lc_staging < <repo>\cpanel\gateway\private\schema.sql"
   ```
5. Check: `SHOW TABLES FROM lc_staging;` should list about 36 app tables plus `_gateway_nonces`.

## Step 3: Lay out the gateway folder

Create this layout:

```
C:\lessoncloud-gateway\
  config.php            (copied from config.sample.php)
  public\index.php
  public\jobs.php
```

Do not copy `.htaccess`. PHP's built-in server ignores it.

## Step 4: Fill in config.php

Open `C:\lessoncloud-gateway\config.php` and set:

- `db_host` to `127.0.0.1` and `db_port` to `3306`.
- Keep only the `staging` environment. Remove `prod` unless the user asks for it.
- `db_name` to `lc_staging`, `db_user` to `lc_stage_rw`, `db_password` to the password from step 2.
- `secret` and `jobs_token`: generate a separate value for each with
  `php -r "echo bin2hex(random_bytes(32));"`. They must not match each other.

Check: `php -r "var_dump(is_array(require 'C:/lessoncloud-gateway/config.php'));"` prints
`bool(true)`.

## Step 5: Start the gateway

```powershell
$env:LC_GATEWAY_CONFIG = "C:\lessoncloud-gateway\config.php"
php -S 127.0.0.1:8080 -t C:\lessoncloud-gateway\public
```

Leave it running. `LC_GATEWAY_CONFIG` tells the gateway where `config.php` is. Do not set
`LC_GATEWAY_ALLOW_HTTP`.

Check from another window: `curl.exe -i http://127.0.0.1:8080/index.php` should return a JSON error
such as `https_required`. That is expected over plain HTTP. A PHP crash, a blank page or a
`config`-related error means something is wrong.

## Step 6: Put HTTPS in front of it

1. Install the tunnel: `winget install Cloudflare.cloudflared`.
2. Start it in a separate window: `cloudflared tunnel --url http://127.0.0.1:8080`.
3. It prints an address like `https://<words>.trycloudflare.com`. Note it.
4. Check: `curl.exe -i -X POST https://<that address>/index.php` should return a 401 JSON error
   such as `unknown_env` or `stale_or_missing_timestamp`, because the request isn't signed. Any of
   those means the tunnel works. `https_required` means it doesn't. `gateway_not_configured` means
   `LC_GATEWAY_CONFIG` was not set in the window running PHP.

This quick-tunnel address changes every time cloudflared restarts. If the user wants a fixed
address, ask before setting up a named tunnel. That needs their Cloudflare account and a domain.

## Step 7: Report to the user

Tell the user:

1. The gateway URL: `https://<address>/index.php`. The workers' URL is the same address with
   `/jobs.php`.
2. That the secret and the jobs token are in `C:\lessoncloud-gateway\config.php`, under
   `staging`. Do not paste them into your report.
3. What they must put in the repository root's `.env.local` on their development machine:
   ```
   DB_GATEWAY_URL=https://<address>/index.php
   DB_GATEWAY_ENV=staging
   DB_GATEWAY_SECRET=<the staging secret from config.php>
   ```
   Then they run `npm run db:gateway:check` from the repository to confirm it works.
4. That two windows must stay open: the PHP server and cloudflared. PHP's built-in server handles
   one request at a time, so it is suitable for development only.

Ask whether they want both processes started automatically at boot (for example with Task
Scheduler). Do not set that up without a yes.
