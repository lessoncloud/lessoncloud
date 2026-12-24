# LessonCloud architecture

Target design: _LessonCloud system architecture_ (draft, 20 December 2026). The site runs serverless on Vercel, GoDaddy cPanel holds only MySQL, a small PHP gateway and FTP files, and two local GPU PCs pull the AI work.

## Target

| Part                    | Does                                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Vercel (Next.js)**    | Web app: wizard, outline review, editor, lesson player, 3D viewer, API routes. No background work.                                          |
| **cPanel PHP gateway**  | `index.php`: HMAC-signed SQL for the Vercel app. `jobs.php`: claim and result for Leo, with its own token.                                  |
| **cPanel MySQL**        | `users`, `lessons`, `sections`, `hotspots`, `models`, `lesson_models`, `jobs`, `workers`, `references`, usage.                              |
| **cPanel FTP (FTPS)**   | Generated images, thumbnails, offline lesson packages, behind Cloudflare.                                                                   |
| **cPanel cron**         | Requeue stuck jobs, check PC heartbeats, route to a capped cloud fallback when the PCs are offline.                                         |
| **Leo (PC 1)**          | Orchestrator: claims jobs, retrieves from Qdrant, writes outline and lesson text with a local LLM, sends media steps to Mig, posts results. |
| **Mig (PC 2)**          | FLUX images, Sketchfab download and licence check, GLB compression, offline packages.                                                       |
| **MSS**                 | Stores GLB models with licence and credit; the player loads models from it.                                                                 |
| **Desktop app (Tauri)** | Plays downloaded lesson packages offline.                                                                                                   |

The browser polls job status; results are saved against the lesson, so a refresh loses nothing.

## Where the code is today

Done:

- **Worker endpoint:** `cpanel/gateway/public/jobs.php` lets Leo claim queued jobs, report progress and post results with its own token (see the [gateway README](../cpanel/gateway/README.md#worker-endpoint-jobsphp)).
- **Database:** MySQL through the gateway (`packages/db/src/gateway-adapter.ts`, `cpanel/gateway/`). Supabase, Postgres, RLS, Docker and the local database are gone. Tenant scoping is enforced in `packages/db/src/client.ts`.
- **AI:** removed from the web app. The Inngest workflows, the AI library, the agent harness, the lesson mentor and the annotation-studio assistant are gone. Generation and image requests are saved as `queued` rows in `jobs` for Leo to claim; the lesson wizard drafts outlines from templates and rules.
- **Leo:** `apps/leo`. It has no database access, so `jobs.payload.workspace` carries the source excerpts, models and folders it may use. Its result is marked `leo: 1`; the web app checks and saves it on the next read (`learning-hub/settle.ts`).
- **Removed features:** blockchain licensing, API keys, webhooks, IoT, digital twins, commerce, social, the public marketplace and catalog, asset moderation and publishing, the creator asset workspace.

Still to move (code present, replaced by the target design later):

- **File storage:** [MSS](mss.md) handles new private GLBs and Sketchfab previews when configured. Existing local and S3 files still resolve. FTP for other images and packages is pending.
- **Schema:** `packages/db/prisma/schema.prisma` defines 36 app tables, down from 73. The gateway nonce table is separate.
  The PDF lists the main records. The app also queries identity and tenant permissions, model
  versions and reviews, source collections, lesson releases, sharing, study progress, folders,
  agent runs and admin records. Removing those tables requires migrating their callers first.
  See the [existing database review](../cpanel/gateway/README.md#existing-73-table-installations).
- **Multi-tenancy:** institutions and tenant-scoped tables remain. The target design has none.
- **Not built yet:** Mig, Qdrant retrieval, the `workers` table and heartbeats, cron, FTPS upload, the Tauri app.

## Code layout

- `apps/web/app/`, `apps/web/components/`: Next.js pages and UI. `/api/v1/*` is dispatched to `apps/web/server/api/`.
- `apps/web/server/api/modules/`: auth, users, tenant, lesson plans, learning (agent, hub, library, wizard), assets (model records), Sketchfab tools, notifications, analytics, audit, platform admin.
- `packages/db/`: Prisma schema and client over the gateway, tenant scoping, seeds.
- `packages/types/`: shared Zod contracts.
- `packages/storage/`: S3-compatible storage (to be replaced by FTP and MSS).
- `cpanel/gateway/`: the PHP gateway deployed to cPanel.
- `cpanel/database/`: MySQL DDL (`schema.sql`) and upgrades.
