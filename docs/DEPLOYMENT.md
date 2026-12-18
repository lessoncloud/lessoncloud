# Deployment preparation

LessonCloud runs as a single root Next.js application with Managed Inngest (`/api/inngest`), external PostgreSQL, and private S3-compatible object storage (Vercel serverless + Managed Inngest free/paid tiers, or self-hosted with `docker-compose.production.yml`).

## Vercel + Managed Inngest setup

1. Deploy the repository root to Vercel (Root Directory: `.`, Build Command: `pnpm build`, which runs Prisma client generation and `next build`).
2. Provision external PostgreSQL (with `void_app` RLS-enforced runtime role, `void_platform`, and migration owner roles) and private S3-compatible storage (with CORS configured for browser `PUT` requests from `PUBLIC_WEB_ORIGIN`: allow `PUT`, expose `ETag`, allow `content-type`, `x-amz-checksum-sha256`, `x-amz-meta-sha256`, `if-none-match`).
3. Configure Managed Inngest and connect it to `https://<your-domain>/api/inngest` with `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` (leave `INNGEST_BASE_URL` unset for Inngest Cloud). All five background workflows (`learning`, `asset-store`, `ai-enrichment`, `notify`, `chain-license`) and the `harness-outbox-reconciler` cron run through `/api/inngest` without Redis.
4. Configure independent 32+ char `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`, `COOKIE_SECURE=true`, `PUBLIC_WEB_ORIGIN`, `CORS_ORIGINS`, AI provider settings, and OAuth callbacks on the production domain. Run `pnpm deploy:check` to validate your `.env.production` before cutover.

## Docker self-hosted alternative

Use `docker-compose.production.yml` with a dedicated ignored `.env.production`:

1. Configure PostgreSQL, S3, and Managed Inngest credentials in `.env.production`.
2. Run `pnpm deploy:check` to validate configuration without printing secrets.
3. Build and start with `docker compose --env-file .env.production -f docker-compose.production.yml up -d --build`. Run through your host's HTTPS reverse proxy to `127.0.0.1:3000`.
4. Verify `/api/v1/health`, sign-up/sign-in, private upload, agent generation, annotation editing, saved history/resume, public/private lesson access, and relevant OAuth callbacks on the actual domain. Create the first central administrator from an existing verified account using `scripts/bootstrap-platform-admin.mts`, then enroll MFA.

## Existing data & optional features

- Back up and restore PostgreSQL and S3 objects, keeping the bucket key layout. Use `scripts/migrate-asset-storage.mts` to verify migrated asset objects before enabling traffic.
- Chain publishing requires a Fuji RPC, publisher key, and deployed contract (`CHAIN_RPC_URL`, `CHAIN_ID`, `CONTRACT_ADDRESS`, `PLATFORM_SIGNER_SEED`). It is disabled when absent.
