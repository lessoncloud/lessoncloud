# Next.js consolidation

## Goal

Consolidate LessonCloud into a single root Next.js application for the UI, HTTP API (`/api/v1/*`), streaming, and Managed Inngest workflows (`/api/inngest`) on Vercel serverless, while preserving all existing features, URLs, saved data, and job history. PostgreSQL and S3-compatible object storage remain external services.

## Completed consolidation

- **Single flat Next.js project (no monorepo / Turborepo / worker packages)**: Merged `apps/web`, `apps/api`, `apps/worker`, and `packages/{ai,config,db,storage,types}` into one root Next.js application (`src/app`, `src/components`, `src/lib/{ai,db,storage,types}`, `src/server/{api,jobs}`, `prisma/`, `test/`, `contracts/`) and removed `pnpm-workspace.yaml`, `turbo.json`, `apps/`, and `packages/`.
- **Native Web-Standard HTTP router (no Fastify / Pino runtime)**: Replaced `fastify`, `@fastify/*`, `fastify-plugin`, and `pino` with a zero-dependency Web-Standard `ApiApp` router (`src/server/api/lib/router.ts`) handling native Web `Request`/`Response`, streaming `ReadableStream` SSE, cookies, HS256 JWT verification, CORS, multipart uploads, scoped raw Stripe webhook parsing, and rate limiting.
- **Direct-to-S3 uploads & serverless-safe storage**: Asset creation (`/assets/upload-intent` + `/assets/complete-upload`), new asset versions (`/assets/:id/complete-upload`), private 3D library models (`/learning/library/upload-intent` + `/learning/library/complete-upload`), and private learning source files (`/learning/sources/upload-intent` + `/learning/sources/complete-upload`) upload directly from the browser to S3 via 10-minute checksum-bound presigned PUT URLs, bypassing Vercel's 4.5 MB request-body limit. Multipart routes remain with automatic fallback when S3 is unconfigured locally, and `writeLearningFile` / `/thumbnails/[cid]` operate directly against S3 without touching read-only serverless disks.
- **Unbuffered streaming & live SSE**: `/api/v1/content/:address`, lesson-plan visual content, thumbnails, and private learning file downloads stream directly from S3/storage with byte-range and `HEAD` support. Agent run events (`/api/v1/learning/agent/runs/:id/events`) stream live SSE chunks via Web `ReadableStream`. Server Components and internal routes dispatch in-process.
- **Managed Inngest workflows (no Redis / BullMQ)**: All five background queues (`learning`, `asset-store`, `ai-enrichment`, `notify`, `chain-license`) plus a 1-minute `harness-outbox-reconciler` cron run through `/api/inngest`. `JobProducer` dispatches directly to Inngest, and `harness_outbox` rows dispatch immediately on commit/approval.
- **Removed legacy infrastructure & tooling**: Removed `bullmq`, `ioredis`, Redis, `turbo.json` / Turborepo, `fastify`, `@fastify/*`, `pino`, `docker/api.Dockerfile`, `docker/worker.Dockerfile`, `docker/nginx/`, `scripts/check-api-health.mjs`, `scripts/check-worker-health.mjs`, and `scripts/reconcile-retired-jobs.mts`.

## Production cutover checklist

1. Deploy the repository root directly to Vercel (Build Command: `pnpm build`, which runs `prisma generate && NODE_ENV=production next build`).
2. Verify bucket CORS for `PUBLIC_WEB_ORIGIN` (`PUT`, `ETag`, `content-type`, `x-amz-checksum-sha256`, `x-amz-meta-sha256`, `if-none-match`).
3. Register `https://<your-domain>/api/inngest` in Managed Inngest and configure `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`.
4. Run `pnpm deploy:check` against `.env.production` before enabling traffic.
