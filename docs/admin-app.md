# Admin portal (`apps/admin-app`)

The LessonCloud team's own app, served at `admin.lessoncloud.app`. It shares the database with the web app, through the same signed gateway, and no API. It can read the web app's sign-in cookie (see *Signing in from lessoncloud.app* below), but keeps its own session.

## What it does

| Page | For | Administrators | Moderators |
| --- | --- | --- | --- |
| Overview | What needs attention, growth, AI job health | Yes | Yes |
| Workspaces | Add an institution, invite people, suspend, restore | Yes | View only |
| Accounts | Find people, add or remove credits, message, change plan or role, sign out, suspend, restore, give admin access | Yes | No |
| Public lessons | Review, take down, and allow a taken-down lesson to be public again | Yes | Yes |
| Feedback | Read and resolve | Yes | Yes |
| Pioneers | Approve, decline and remove Pioneers; who teaches where; teaching profiles as CSV (administrators, after a fresh code) | Yes | View only, no download |
| Announcements | Send to and withdraw from people's notifications | Yes | No |
| AI jobs | Retry, cancel, close stale jobs | Yes | Yes |
| How Leo works | AI requests of the last 24 hours on a map of the AI steps: timing, textbook pages and prompt versions used | Yes | No |
| AI prompts | Read, compare, edit and roll back the AI's prompts | Yes | No |
| System | Web app, AI worker and database health | Yes | No |
| Audit log | Every admin change and workspace event, with CSV download | Yes | No |
| Admin team | Roles, authenticator resets, removal | Yes | No |

`lib/permissions.ts` is the list the code uses. What people ask the AI, private files and private lessons are never shown. *How Leo works* leaves out lesson titles, except for the administrator's own lessons. *AI prompts* shows LessonCloud's own instructions, not what people typed; saving and switching needs migration 13 and is recorded in the audit log.

## Run it locally

`npm run dev` starts the web app and this portal together; the portal is on http://localhost:3001, and the web app's "Admin Panel" link opens it. `npm run dev:admin` starts only the portal. Both read the root `.env.local`. It uses whichever database `DB_GATEWAY_*` points to. The sidebar says Live data unless `ADMIN_TEST_DATA=true`.

## Deploy

1. Create a second Vercel project from this repository with Root Directory `apps/admin-app`, and add the domain `admin.lessoncloud.app`.
2. Set these variables on it:

   | Variable | Value |
   | --- | --- |
   | `ADMIN_APP_ORIGIN` | `https://admin.lessoncloud.app` |
   | `ADMIN_AUTH_SECRET` | 32 or more random characters, used nowhere else. Generate your own: `openssl rand -base64 48` |
   | `PUBLIC_WEB_ORIGIN` | `https://lessoncloud.app` (the default in Vercel Production; http or localhost is refused there) |
   | `DB_GATEWAY_URL`, `DB_GATEWAY_ENV`, `DB_GATEWAY_SECRET` | same as the web app |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | same as the web app; leave out to turn Google sign-in off |
   | `ADMIN_TEST_DATA` | leave unset. `true` only on a portal whose database holds no real people; the sidebar then says Test data instead of Live data |
   | `ADMIN_IP_ALLOWLIST` | optional, e.g. `203.0.113.7,198.51.100.0/24` |
   | `CRON_SECRET` | random characters, for the daily check that the web app's daily job finished. Without it that one alert is off |
   | `Microsoft_Graph_API_*` | same as the web app; needed for emails, alerts included |
   | `JWT_ACCESS_SECRET` | optional: the web app's own value, to offer "Continue as …" (below) |

3. In Google Cloud Console, add `https://admin.lessoncloud.app/api/auth/google/callback` to the OAuth client's redirect URIs (and `http://localhost:3001/api/auth/google/callback` for local use).
4. Give the first administrator access, from a machine whose `DB_GATEWAY_*` points at that database:
   `npm run admin:bootstrap -- --email person@example.com`
   They need an existing LessonCloud account and have 72 hours to sign in and set up a passkey or authenticator. The command refuses once one administrator is set up.
5. On a database without the `platform_passkeys` table, run `cpanel/database/migrations/02_db_migration_platform_passkeys.sql` as a user who may create tables (the gateway's own user may not). If the table exists without a `site` column, run `14_db_migration_passkey_site.sql` too. Until then the portal works with authenticator codes only, and **My access** says so.
6. Add a second administrator from Accounts, so a lost phone cannot lock everyone out.
7. Set `ADMIN_APP_ORIGIN` on the web app's project too. Its old `/workspace/platform` page then redirects here and its platform API is switched off.

Restrict preview deployments of this project (Vercel Deployment Protection), or give them staging variables.

## Signing in from lessoncloud.app

Someone already signed in on lessoncloud.app who holds admin access sees **Continue as <email>** on the sign-in page. It stands in for the password or Google step only: the authenticator code or passkey is still asked for, the IP allow-list still applies, and the portal then opens its own `__Host-lc_admin` session with its usual 30-minute idle and 8-hour limits. Signing out of lessoncloud.app does not end an admin session.

To turn it on:

1. On the web app's project, set `COOKIE_DOMAIN=.lessoncloud.app`. Its sign-in cookies (`vs_access`, `vs_refresh`) are then shared with every `*.lessoncloud.app` site.
2. Add `https://admin.lessoncloud.app` and `https://academy.lessoncloud.app` to the web app's `CORS_ORIGINS`. The portal uses it to renew a lapsed 15-minute access cookie; Academy uses it to show who is signed in.
3. On this project, set `JWT_ACCESS_SECRET` to the web app's value. The portal only verifies tokens with it (`lib/lessoncloud-token.ts`): HS256, `typ: access`, not expired, not an API key.

Locally the cookie already reaches http://localhost:3001, because cookies ignore the port.

## Security model

- **Sign-in:** password or linked Google account, then always a passkey or an authenticator code. Codes and recovery codes work once. Five wrong tries lock that person from that address for 15 minutes.
- **Passkeys:** one is enough to sign in, because the device also checks a fingerprint, face or PIN. They are tied to the portal's exact address (`ADMIN_APP_ORIGIN`), so changing that address ends them, and one made on localhost doesn't work in production (`site` records where each was made). An authenticator set up on localhost doesn't either, because each portal has its own `ADMIN_AUTH_SECRET`. A recovery code works at both: use one to sign in at the other address, then add a passkey there. Resetting someone's authenticator or removing their access ends their passkeys too. The code is in `server/passkeys.ts`.
- **Sessions:** end after 30 idle minutes or 8 hours, and at once when the password, Google link, authenticator or role changes. Only a hash is stored.
- **Sensitive changes** ask for a passkey or a new code if the last one is over 10 minutes old.
- **Every action** goes through `run()` in `server/run.ts`: origin, session, permission, recent code, validated input. A page checks access through `secured()` or `requireSession()`.
- **Every change** goes through `commit()` in `server/db.ts`, or a transaction, together with its audit event. The rules that protect the last administrator are checked inside the same transaction.
- **Changing `ADMIN_AUTH_SECRET`** makes all authenticators unreadable. If every administrator is locked out, set `revoked_at` on their `platform_access` rows and run the bootstrap command again.

## Alerts

Every administrator who has finished setup is emailed when:

| Problem | Noticed by |
| --- | --- |
| No AI worker is taking work | the web app, when someone's AI request goes unclaimed |
| The AI service can't be reached (3 failures in 15 minutes) | the web app, when a request fails |
| Part of the daily job failed | the daily job itself |
| The daily job didn't finish in 26 hours | this portal's own daily check, `/api/cron/checks`, at 05:00 UTC |
| Sign-ins blocked, or over 15 failed in 15 minutes | this portal's sign-in |

Each kind is sent once per quiet period (3 to 20 hours) and recorded in the audit log. The wording is the *Alert for administrators* email. The code is `packages/db/src/team-alerts.ts`.

If the database, the web app or Vercel itself is down, no alert can be sent: use an outside uptime monitor on `https://lessoncloud.app/api/v1/health` for that. A stopped AI worker is noticed at the next AI request, not before.

## Known limits

- Someone who set up with only a passkey can add more passkeys, but needs a reset by another administrator to switch to an authenticator app.
- Suspending or signing someone out ends their web session, but a web access token already issued works for up to 15 minutes.
- **Credits:** added credits stay until used and are kept on top of the monthly allowance; if this month's top-up is still due, it is applied first. Removing never takes a balance below zero. The person is notified (and emailed) when credits are added, not when they are removed. Nobody can change their own credits, and every change keeps its reason in the audit log and in the account's credit history.
- Someone on the admin team can't be suspended until their admin access is removed.
- Taking a lesson down covers all its public versions, takes back credits refilled for it, and stops its author making it public again until someone chooses **Allow publishing** (Public lessons > Taken down). A copy of the lesson is a new lesson and isn't blocked; suspend the account if that matters.
- Invitations are links to send yourself; the platform has no outgoing email.
