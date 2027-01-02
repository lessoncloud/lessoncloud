# Admin portal (`apps/admin-app`)

The LessonCloud team's own app, served at `admin.lessoncloud.app`. It shares the database with the web app, through the same signed gateway, and no API. It can read the web app's sign-in cookie (see *Signing in from lessoncloud.app* below), but keeps its own session.

## What it does

| Page | For | Administrators | Moderators | Support |
| --- | --- | --- | --- | --- |
| Overview | What needs attention, growth, AI job health | Yes | Yes | Yes, without AI job or report alerts |
| Analytics | Who joins, stays and pays, and how institutions are doing | Yes | No | No |
| Workspaces | Add an institution, invite people, suspend, restore | Yes | View only | View only |
| Accounts | Find and sort people, act on several at once, download the list as CSV (after a fresh code), add or remove credits, message, change plan or role, sign out, suspend, restore, give admin access | Yes | No | View and sign people out only |
| Plans | Requests for a paid plan, plans that end soon, everyone on a paid plan; activate, renew, set an end date | Yes | No | No |
| Reports | What people reported about public lessons, simulations and 3D models; take down or dismiss | Yes | Yes | No |
| Public content | Public lessons and simulations: review, take down, and allow again | Yes | Yes | No |
| Student consent | See and record a parent's or guardian's consent for students under 18 | Yes | No | No |
| Privacy requests | Track requests about personal data and their deadlines, download a person's data, close an account | Yes | No | No |
| Feedback | Read, reply, resolve, set an owner and priority, add internal notes | Yes | Yes | Yes |
| Pioneers | Approve, decline and remove Pioneers; who teaches where; teaching profiles as CSV (administrators, after a fresh code) | Yes | View only, no download | No |
| Academy | Workshops, certificates and hosts: edit, cancel, change host, release Day 2, correct or withdraw a certificate, stop someone hosting | Yes | No | No |
| Announcements | Send now or schedule, and withdraw from people's notifications | Yes | No | No |
| Newsletters | Leo's weekly draft: edit, redraw the banner, test, approve, cancel, send; subscribers and why people left | Yes | No | No |
| Approvals | Approve or decline another administrator's risky changes, withdraw your own | Yes | No | No |
| AI jobs | Retry, cancel, close stale jobs | Yes | Yes | No |
| AI costs | Credits spent on AI by feature, plan and person, and unusual use | Yes | No | No |
| How Leo works | AI requests of the last 24 hours on a map of the AI steps: timing, textbook pages and prompt versions used | Yes | No | No |
| AI prompts | Read, compare, edit and roll back the AI's prompts | Yes | No | No |
| Service controls | Maintenance mode, and pausing sign-ups, AI, pictures, the AI voice, uploads, public sharing or newsletters | Yes | No | No |
| System | Web app, AI worker and database health, the daily job's history, backups | Yes | No | No |
| Audit log | Every admin change and workspace event, with CSV download | Yes | No | No |
| Admin team | Roles, authenticator resets, removal | Yes | No | No |

`lib/permissions.ts` is the list the code uses. Support can't change credits, plans, roles or suspensions, message people except to answer their feedback, handle privacy requests, or sign out anyone on the admin team. Give or change a role from the person's account or from *Admin team*; they sign in again after a change. What people ask the AI, private files and private lessons are never shown. *How Leo works* leaves out lesson titles, except for the administrator's own lessons. *AI prompts* shows LessonCloud's own instructions, not what people typed; saving and switching needs migration 13 and is recorded in the audit log.

## Run it locally

`npm run dev` starts the web app and this portal together; the portal is on http://localhost:3001, and the web app's "Admin Panel" link opens it. `npm run dev:admin` starts only the portal. Both read the root `.env.local`. It uses whichever database `DB_GATEWAY_*` points to. The sidebar says Live data unless `ADMIN_TEST_DATA=true`.

## Deploy

1. Create a Railway service from this repository for `apps/admin-app`, and add the domain `admin.lessoncloud.app`.
2. Set these variables on it. Without `ADMIN_AUTH_SECRET` or `DB_GATEWAY_ENV`, sign-in says it is temporarily unavailable:

   | Variable | Value |
   | --- | --- |
   | `ADMIN_APP_ORIGIN` | `https://admin.lessoncloud.app` |
   | `ADMIN_AUTH_SECRET` | 32 or more random characters, used nowhere else. Generate your own: `openssl rand -base64 48` |
   | `PUBLIC_WEB_ORIGIN` | `https://lessoncloud.app` (the default in production; http or localhost is refused there) |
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
7. The web app's Admin Panel link opens `https://admin.lessoncloud.app` (`http://localhost:3001` in development) without any setting. Set `ADMIN_APP_ORIGIN` on the web service only if the portal is at another address. The old `/workspace/platform` address redirects here; the web app has no admin pages or admin API of its own.

Keep `ADMIN_AUTH_SECRET` when moving hosts: with a new one, existing authenticator codes stop working.

## Signing in from lessoncloud.app

Someone already signed in on lessoncloud.app who holds admin access sees **Continue as <email>** on the sign-in page. It stands in for the password or Google step only: the authenticator code or passkey is still asked for, the IP allow-list still applies, and the portal then opens its own `__Host-lc_admin` session with its usual 30-minute idle and 8-hour limits. Signing out of lessoncloud.app does not end an admin session.

To turn it on:

1. On the web app's project, set `COOKIE_DOMAIN=.lessoncloud.app`. Its sign-in cookies (`vs_access`, `vs_refresh`) are then shared with every `*.lessoncloud.app` site.
2. Nothing to add to the web app's `CORS_ORIGINS`: it always allows the portal and Academy. The portal uses it to renew a lapsed 15-minute access cookie; Academy uses it to show who is signed in.
3. On this project, set `JWT_ACCESS_SECRET` to the web app's value. The portal only verifies tokens with it (`lib/lessoncloud-token.ts`): HS256, `typ: access`, not expired, not an API key.

Locally the cookie already reaches http://localhost:3001, because cookies ignore the port.

## Maintenance mode, paused features and backups

*Service controls* writes to `platform_switches` (migration 21). The web app reads it for each API request and keeps the answer for up to a minute (`packages/db/src/platform-switches.ts`, applied in `apps/web/server/api/lib/switches.ts`), so nothing is deployed. These act at once, without a second approval, because they are for emergencies and can be undone; each asks for a fresh code and a reason, and maintenance mode emails every administrator.

- **Maintenance mode** refuses every API request except health, status and signing out, with 503 `MAINTENANCE`, and covers the site with a maintenance page. It also stops the daily job, which doesn't run again until the next day. Lesson builds already running can save for about 5 more minutes, and the AI workers on the database PC keep going: stop them before restoring a database.
- **If the database can't be reached** before a server has read the switches, it assumes that everything is on. The site then shows its usual "can't reach its database" message.
- **Backups** are made by `cpanel/gateway/worker/backup.php` on the database PC, set up with `cpanel/gateway/worker/WINDOWS-BACKUP-SETUP.md`. The daily check raises an alert when the last one failed or is over 30 hours old, but only once a first backup has run.

## Security model

- **Sign-in:** password or linked Google account, then always a passkey or an authenticator code. Codes and recovery codes work once. Five wrong tries lock that person from that address for 15 minutes.
- **Passkeys:** one is enough to sign in, because the device also checks a fingerprint, face or PIN. They are tied to the portal's exact address (`ADMIN_APP_ORIGIN`), so changing that address ends them, and one made on localhost doesn't work in production (`site` records where each was made). An authenticator set up on localhost doesn't either, because each portal has its own `ADMIN_AUTH_SECRET`. A recovery code works at both: use one to sign in at the other address, then add a passkey there. Resetting someone's authenticator or removing their access ends their passkeys too. The code is in `server/passkeys.ts`.
- **Sessions:** end after 30 idle minutes or 8 hours, and at once when the password, Google link, authenticator or role changes. Only a hash is stored.
- **Sensitive changes** ask for a passkey or a new code if the last one is over 10 minutes old.
- **Every action** goes through `run()` in `server/run.ts`: origin, session, permission, recent code, validated input. A page checks access through `secured()` or `requireSession()`.
- **Every change** goes through `commit()` in `server/db.ts`, or a transaction, together with its audit event. The rules that protect the last administrator are checked inside the same transaction.
- **Changing `ADMIN_AUTH_SECRET`** makes all authenticators unreadable. If every administrator is locked out, set `revoked_at` on their `platform_access` rows and run the bootstrap command again.

## Audit log

- **Protected copy:** MySQL copies each admin event to `lc_audit.platform_events` with a trigger (migration 18). The gateway's user may only read it, so neither app, nor anyone with the gateway's secret, can change or delete the copy. Someone with the database's root password still can. *Audit log* compares the two on each visit, and the daily check emails administrators about records that were deleted, changed or never copied. The code is `packages/db/src/audit-copy.ts`.
- **What the copy holds:** who, what, whom, when, and the details without names, emails, addresses and free text, plus a hash of the full details. Erasing a person's data therefore never touches it. Failed sign-ins and alert emails aren't copied, because the portal removes some of them itself. The workspaces' own log (`audit_logs`) isn't copied either.
- **Who looked at whom:** opening an account or a workspace is recorded, once an hour for each person (`recordView` in `server/audit.ts`). Lists and searches aren't.
- **Access review:** every 90 days an administrator checks the *Admin team* list and chooses **Record a review**; Overview says when it is due. People who haven't signed in for 60 days are marked.

## Alerts

Every administrator who has finished setup is emailed when:

| Problem | Noticed by |
| --- | --- |
| No AI worker is taking work | the web app, when someone's AI request goes unclaimed |
| The AI service can't be reached (3 failures in 15 minutes) | the web app, when a request fails |
| Part of the daily job failed | the daily job itself |
| The daily job didn't finish in 26 hours | this portal's own daily check, `/api/cron/checks`, called by `scripts/daily-jobs` at 03:00 UTC |
| Sign-ins blocked, or over 15 failed in 15 minutes | this portal's sign-in |
| Someone asked for a paid plan, or to renew one | the web app, when the request is saved |
| Someone reported public content | the web app, when a new report is saved |
| A newsletter waits for approval, or couldn't be written | the web app's newsletter job |
| The audit log doesn't match its protected copy | this portal's own daily check |

Each kind is sent once per quiet period (3 to 20 hours) and recorded in the audit log. The wording is the *Alert for administrators* email. The code is `packages/db/src/team-alerts.ts`.

If the database, the web app or Railway itself is down, no alert can be sent: use an outside uptime monitor on `https://lessoncloud.app/api/v1/health` for that. A stopped AI worker is noticed at the next AI request, not before.

## Newsletters

“Plan Your Week” goes out on Monday UTC to adults who asked for it. Enter the default in UTC under Newsletters. The initial 02:30 UTC is 8 am IST. The live preview and approval times use India time, including Tuesday for UTC times from 18:30 onward.
The list changes future issues only. Saving on a draft changes its slot and the default together, including moving an old Sunday draft to Monday. Approved issues keep their times. The latest `platform.newsletter.scheduled` audit event supplies the default.
The database PC asks `/api/v1/internal/newsletter-delivery` every minute on Monday UTC (`cpanel/gateway/worker/WINDOWS-NEWSLETTER-SETUP.md`), because Railway's schedules run at most every 5 minutes and can start late. `scripts/daily-jobs` calls `/api/v1/internal/newsletter` once a day at about 03:00 UTC for preparation, reminders, retries, and as the fallback when the PC is off. Both use `CRON_SECRET` and the web email settings.

- From Thursday it asks Leo for a draft and Mig for a banner, if anyone is subscribed. Administrators are emailed. Nothing is sent until one of them approves it on *Newsletters*; an issue that isn't approved within two days of its Monday is closed.
- Each copy is recorded in `newsletter_sends` before it is sent. A copy with an unknown result is never sent again. Two accounts with the same email get one copy.
- Maintenance mode or *Newsletters* under Service controls stops sending. Pausing the AI stops writing.
- People subscribe with an unticked box at sign-up or under Settings > Notifications, and unsubscribe there after signing in. They are then asked why; answering is optional.
- Tables: migrations 24 and 25. Code: `packages/db/src/newsletter*.ts`, `apps/web/server/api/modules/newsletter`, `server/newsletters.ts` and `server/newsletter-actions.ts`.

## Plans

There is no payment provider. People ask on the pricing page, an administrator agrees payment with them and then activates the plan on *Plans* or on the person's account, for 1, 3, 6 or 12 months or without an end date. Renewing adds time to what is left.

- A request is a `plan.requested` audit record. It stays open until the person's plan is changed or renewed, or the request is closed.
- A week before the end the person is reminded once, by notification and email. At the end the web app's daily job moves them to Free, so it needs `CRON_SECRET` there. Lessons and remaining credits stay; leaving Pro pauses their teaching team.
- A Pioneer's free Plus ends by its own rule and gets no reminder. Renewing it here makes it an ordinary plan.
- The code is `packages/db/src/plan-requests.ts` and `server/plan-actions.ts`.

## Second approval

Three changes wait on *Approvals* until another administrator approves them (table `admin_approvals`, migration 17; without it they work as before):

- more than 100,000 credits for one person, counting what the same administrator gave them in the last 24 hours
- an announcement to everyone (the two narrower audiences are sent at once)
- putting a saved AI prompt version in use (going back to the built-in text is immediate, so a bad prompt can be undone)

Nobody approves their own request or credits for themselves. A request runs out after 7 days, and one per person, prompt or announcement can wait at a time. Approving makes the change in the same transaction; the audit log records it under the person who asked, with `approvedBy`. It is refused if the person who asked is no longer an administrator, or if the prompt in use has changed since. The other administrators are emailed (*Second approval* under Emails). The code is `server/approvals.ts`; it takes two administrators who can sign in.

## AI costs

Shows what AI work cost in credits, from the credit records, for the last 7, 30 or 90 days. Refunds are taken off. It is what people were charged, not money: the AI runs on LessonCloud's own computer. Three things make the real use a little higher than shown: work done after a balance ran out is charged only up to that balance, failed requests aren't charged, and some covers are drawn free. The split by plan uses the plan people have now.

The daily check emails administrators when, in 24 hours, one person used at least 15,000 credits and 5 times their usual day, or everyone together used at least 50,000 and 3 times the usual. "Usual" is the average of the 28 days before. The limits are in `server/ai-usage.ts`. A new AI feature needs a name in `lib/ai-features.ts`.

## Student consent

Needs migration 19; until then students aged 13 to 17 can't sign up. Sign-up asks students for an age group. Under 13 is refused. From 13 to 17 the account is made but stays closed until a parent or guardian agrees on `/guardian`, opened from an emailed link that works for 30 days. They can withdraw there later, which closes the account again. An institution confirms consent when it invites a student, and that account opens straight away.

*Student consent* lists who is waiting, who agreed and who refused or withdrew. On the person's account, *Record consent* is for consent that arrived another way, such as a signed form (say how it was checked), and *Withdraw consent* is for requests that come by email. Both ask for a passkey or code. A refusal or withdrawal alerts administrators and deletes nothing: close the account through a privacy request if its data should go.

Every answer is also an audit event without names or addresses, so the proof stays after an account is erased. The emailed link shows that someone with that address agreed, not that they are the parent or an adult.

## Privacy requests

Needs migration 15. Requests arrive by email at support@lessoncloud.app; log each one on *Privacy requests* so its deadlines count: a reply within 30 days and deletion within 90, as the privacy policy promises. Administrators get an alert five days before either date.

- **Check who is asking.** Act only on a request sent from the address the account uses. One request covers every account with that address.
- **See their data.** *Download their data* makes a JSON file to send to the person. It lists pictures, 3D models and documents by name without including them, and leaves out passwords and sign-in tokens. Each download is in the audit log.
- **Close the account.** *Schedule deletion* emails the person and waits 14 days; cancel any time before. The web app's daily job then closes it, so it needs `CRON_SECRET` there. A run that fails is tried again the next day and raises the daily job alert. People with admin access, and the only administrator of an institution others still use, must be dealt with first.
- **After closing.** Personal data is deleted or anonymised. Credit and audit records stay without the name, and the request keeps only its dates. Database backups, the AI service's own logs and email mailboxes are outside this and follow their own retention. Uploaded 3D models are unlinked in model storage, which doesn't delete the file itself.

## Reports

Needs migration 16; until it is run, the Report form points people to support@lessoncloud.app and nothing is saved. Anyone can report a lesson that is public on Discover, or a simulation or 3D model behind a public link, without an account. The same person counts once per item, and there are limits on how many reports one person can send in a day and one item can collect.

- **Take down** makes the item private and closes its open reports. **Dismiss** closes the reports and leaves the item public. Signed-in reporters are told the outcome in their notifications; the author never sees who reported.
- **A simulation or 3D model taken down** loses its public link and its public listing, and its author can't share it again until someone allows it. Lessons that already use it aren't changed. A copy is a new item and isn't blocked.
- The code is `packages/db/src/content-reports.ts` and `server/reports.ts`. Every path that shares a simulation or model publicly must call `assertSharingAllowed` in the web app's `model-shares.ts`.

## Known limits

- Someone who set up with only a passkey can add more passkeys, but needs a reset by another administrator to switch to an authenticator app.
- Suspending or signing someone out ends their web session, but a web access token already issued works for up to 15 minutes.
- **Credits:** added credits stay until used and are kept on top of the monthly allowance; if this month's top-up is still due, it is applied first. Removing never takes a balance below zero. The person is notified (and emailed) when credits are added, not when they are removed. Nobody can change their own credits, and every change keeps its reason in the audit log and in the account's credit history.
- Someone on the admin team can't be suspended until their admin access is removed.
- Taking a lesson down covers all its public versions, takes back credits refilled for it, and stops its author making it public again until someone chooses **Allow publishing** (Public content > Show: lessons taken down). A copy of the lesson is a new lesson and isn't blocked; suspend the account if that matters.
- Invitations are links to send yourself; the platform has no outgoing email.

## Product activity

Open **Analytics → Product activity** for 7, 30 or 90 UTC days. Only administrators with
`analytics.read` see it. The account page also checks `accounts.read` and logs each view.
The timeline includes up to 40 events over 90 days. It never selects prompts, files, titles or raw error text.

- Activation counts teachers whose first surviving lesson was saved within 24 hours. People still in their first day are excluded.
- Seven-day return uses the previous complete signup cohort. A session renewal can happen in an idle tab, so this is an estimate.
- Signup starts count verified email code requests (including resends) and Google onboarding redirects. Final submissions count attempts. These anonymous counts cannot identify individual drop-offs.
- AI, PDF and lesson outcomes use the current state of retained service records. Unfinished tasks do not count in the success rate.
- Teachers can opt in per browser under **Settings → Privacy & security**. Visible, focused tabs count time in five-second samples for one minute after interaction. A visit ends on reload or 30 minutes of inactivity. Batches are best effort and can arrive up to a minute late. An open browser with no recent activity stops sending updates.

The three tables come from `23_db_migration_activity.sql`. The existing daily publish-reminders cron
rolls up events, removes details after 90 days and removes daily counts after 12 months. Keep the
authentication sessions table for historical return estimates. Account exports and erasure include the new records.

### Daily product checks and public arrivals

Admin Cron checks yesterday (UTC) at 05:00 UTC. It sends one combined team alert
with a 20-hour quiet period for three failed signup submissions, two accounts with
failed or empty PDFs, two accounts with failed lesson builds, three teachers asked
for a grade with files attached, or three teachers with a request and no saved
lesson within 24 hours. The last check uses requests from two days ago.
The last two signals use voluntary activity. Neither proves an error or abandonment.
Thresholds live in apps/admin-app/lib/friction.ts. Configure CRON_SECRET and
the existing team alert email delivery before rollout.

Home, Pricing, Pioneers and Contact record one visible entry per document load.
The browser skips DNT and GPC. It posts five fixed categories without credentials
or referrer to /api/v1/activity/landing. Each becomes a separate public: daily
counter in migration 23 storage, expired by activityUpkeep. Counts include reloads,
can include automated traffic and cannot measure unique visitors or attribute
a signup to a source. Review privacy notices and consent settings before rollout.

### Campaigns

Analytics → Campaigns and QR codes uses the configured web origin. Administrators
create links with campaigns.manage. The immutable platform.campaign.created event
is the link definition. Use public tags only. Campaign, source and medium are required,
with optional term and content. Each combination and destination has a separate row.
A matching URL can be typed manually. The QR encodes exactly the copied link.

Only registered combinations allocate utm:visit, utm:signup and utm:lesson daily
totals. The browser keeps the most recent valid tag digest in sessionStorage
for up to 24 hours of use. Email and Google teacher signup issue a signed receipt
bound to that account for another 24 hours. No learner conversion is recorded.
On creation, a lesson counts if it is the earliest surviving lesson for the owner.
Deletion of that first lesson during the window can allow another to count.
The receipt stays out of campaign records, job payloads and AI inputs.
Reports compare UTC event totals, not unique people or fixed cohorts. Reloads
can raise landing totals and blocking storage or changing tabs can lose conversions.
The event definitions outlive the 12-month rolling counters.
