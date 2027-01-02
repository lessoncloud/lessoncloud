# Daily jobs on Railway

A small service that runs once a day at 03:00 UTC (8:30 am in India), calls these in order and exits:

1. `lessoncloud.app/api/v1/internal/newsletter`: prepares the newsletter, and sends an approved one if the database PC didn't.
2. `lessoncloud.app/api/v1/internal/publish-reminders`: the daily job (refills, refunds, plan end dates, Pioneers, privacy erasure, reminders).
3. `admin.lessoncloud.app/api/cron/checks`: tells administrators if something above, the backup or the audit log needs attention.

## Set up

1. In the Railway project: **New > GitHub Repo**, this repository. Name the service `daily-jobs`.
2. **Settings > Root Directory**: `/scripts/daily-jobs`. **Config file path**: `/scripts/daily-jobs/railway.json` (it holds the schedule). Branch: `main`.
3. **Variables**: `CRON_SECRET`, the same value as on the web service, and `ADMIN_CRON_SECRET`, the same value as `CRON_SECRET` on the admin service. Leave the second out if both are equal.
4. Don't add a domain. Run it once by hand and read its log: three lines starting with `OK`.

`WEB_ORIGIN` and `ADMIN_ORIGIN` change the addresses. Each job may run more than once a day without harm.
