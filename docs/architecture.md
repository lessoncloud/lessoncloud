# Current LessonCloud architecture

## Product surfaces

Learning consists of the personal agent, reusable sources/model library, lesson editor, annotation editor, immutable lesson releases, study/player/presentation and discovery. Individual, institution-only and public audiences are enforced on the server. The asset workspace remains separate: upload, review, licence/ownership records and marketplace.

## Unified Next.js application

- `src/app/` & `src/components/`: Next.js App Router UI, SSR pages, `/api/v1/*` API route dispatcher, `/api/inngest` workflow endpoint, and media routes (`/ipfs/[cid]`, `/thumbnails/[cid]`).
- `src/server/api/`: Web-Standard API router (`src/server/api/lib/router.ts`) and domain modules for auth, assets, review, licensing, learning studio/agent/hub, commerce, analytics, social, and platform admin.
- `src/server/jobs/`: Inngest functions and processors (`learning`, `asset-store`, `ai-enrichment`, `notify`, `chain-license`, and `harness-outbox-reconciler`).

## Core libraries (`src/lib/`)

- `src/lib/ai/`: provider-neutral text generation and validated provider configuration.
- `src/lib/types/`: validated learning, annotation, API, RBAC, and job Zod contracts.
- `src/lib/storage/`: S3-compatible object persistence, immutable checksum checks, presigned direct uploads, and streaming downloads.
- `src/lib/db/` & `prisma/`: Prisma schema/migrations, tenant transactions/RLS (`withTenant` / `withPlatform`), learning storage, and explicit public catalog projections.
- `contracts/`: Foundry Solidity asset ownership/licensing registry (`AssetLicenseRegistry.sol`).

## Storage and access

Private learning objects are under `learning/<workspace>/…`; only owner/release-authorized routes may retrieve them. Asset objects are under `assets/<content-address>`. Direct browser-to-S3 presigned PUT uploads store verified bytes in S3 with an atomic database record, with multipart fallback when S3 is unconfigured locally. API content reads require an explicit public catalog entry or current tenant/asset permission. Lesson visual routes authorize the immutable release before streaming its declared visual. These routes never accept arbitrary bucket/key URLs.

Existing content identifiers, stored lesson definitions and original on-chain references are preserved. Compatibility database names do not imply an IPFS runtime dependency. No Kubo node or public private-bucket gateway is required. Private delivery uses `private, no-store` headers, including the historical URL forwarding route and edge configuration.

## Jobs and learning state

Learning job/task records, agent events and checkpoints preserve conversation progress and retry evidence. Managed Inngest runs all durable workflows asynchronously via `/api/inngest` with PostgreSQL outbox reconciliation. Assessment rules remain server-authoritative. Generated drafts and model annotations require review before publication. AI outages preserve manual authoring and existing content.

## Infrastructure

Next.js serves UI, API, and `/api/inngest` together (deployable to Vercel serverless or self-hosted containers); PostgreSQL supplies tenant-isolated state; S3/MinIO stores bytes; Managed Inngest (cloud or local `inngest dev`) orchestrates background workflows. A configured Fuji registry is optional for asset licensing and must support the current metadata URI format before publishing is enabled. Retired feature tables and their applied migrations are historical records, not active applications.
