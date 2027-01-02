# LessonCloud

Teachers write a prompt, answer a short wizard, confirm an outline and get a lesson with 3D models, hotspots and a quiz, which they can present, edit or study.

See [architecture](docs/architecture.md) for how the parts fit together and what is still being moved.

## Local setup

Use Node 20–24 and npm.

```sh
npm install
cp .env.example .env.local   # then fill DB_GATEWAY_SECRET and the JWT secrets
npm run db:gateway:check     # signed SELECT through the cPanel gateway
npm run dev                  # web app http://localhost:3000, admin portal http://localhost:3001
```

Local development uses the **staging** MySQL database through the PHP gateway; nothing runs a local database. Never point `.env.local` at prod.

## Repository layout

npm workspaces:

| Path | What it is |
| --- | --- |
| `apps/web` | The Next.js app: pages (`app/`), UI (`components/`), client helpers (`lib/`) and the `/api/v1` API (`server/`). One stylesheet, `app/globals.css`. |
| `apps/admin-app` | The admin portal at admin.lessoncloud.app, deployed on its own. See `docs/admin-app.md`. |
| `packages/types` | `@lessoncloud/types`: shared Zod contracts and DTOs. |
| `packages/storage` | `@lessoncloud/storage`: S3-compatible file storage. |
| `packages/db` | `@lessoncloud/db`: Prisma schema and client, the MySQL gateway client and adapter, tenant scoping, seeds. |
| `cpanel/` | What runs on cPanel: the PHP gateway (`gateway/`) and the MySQL schema (`database/`). |
| `scripts/` | Repository tasks: gateway check, Supabase → MySQL migration, deployment check. |
| `docs/` | Architecture and feature notes. |

Packages export their TypeScript source directly; `apps/web` transpiles them. One `.env.local` lives at the repository root and is loaded by the app and the scripts.

Private files use S3-compatible storage when `S3_*` is set. Without it, lesson sources are kept on local disk in `.staging/`; uploading models needs a real bucket.

The web app runs no AI. Lesson text, images and model work are queued as jobs for Leo and Mig (see [architecture](docs/architecture.md)).

## Database

MySQL on GoDaddy cPanel, reached only through the signed PHP gateway in [`cpanel/gateway/`](cpanel/gateway/README.md). Prisma still describes the schema ([`packages/db/prisma/schema.prisma`](packages/db/prisma/schema.prisma)); a custom driver adapter sends every query through the gateway.

- Fresh database: run `cpanel/database/schema.sql`, then `cpanel/gateway/private/schema.sql`.
- Existing database: apply `cpanel/database/upgrades.sql`.
- One-time copy from the old Supabase database: `npm run db:migrate:mysql --dry-run` (see the gateway README).

## Checks

```sh
npm run typecheck   # every workspace
npm run lint
npm run build
```

## Deployment

Railway builds `main`, one service each:

| Service | What | Notes |
| --- | --- | --- |
| web | `apps/web`, lessoncloud.app | Variables from `.env.example`, with public https addresses |
| admin | `apps/admin-app`, admin.lessoncloud.app | [docs/admin-app.md](docs/admin-app.md) |
| academy | `apps/academy-app`, academy.lessoncloud.app | |
| daily-jobs | `scripts/daily-jobs`, every day at 03:00 UTC | [set-up](scripts/daily-jobs/README.md) |

Don't paste `.env.local` into a service: it holds localhost addresses. `NEXT_PUBLIC_*` values are read when a service is built, so redeploy after changing one.

Other docs: [annotation workspace](docs/ANNOTATION-WORKSPACE.md), [Sketchfab setup](docs/SKETCHFAB-OAUTH-REGISTRATION.md).
