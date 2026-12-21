# LessonCloud

Teachers write a prompt, answer a short wizard, confirm an outline and get a lesson with 3D models, hotspots and a quiz, which they can present, edit or study.

See [architecture](docs/architecture.md) for how the parts fit together and what is still being moved.

## Local setup

Use Node 20–24 and the pnpm version pinned in `package.json` (`npm install -g pnpm@9.15.9` if corepack is unavailable).

```sh
pnpm install --frozen-lockfile
cp .env.example .env      # then fill DB_GATEWAY_SECRET and the JWT secrets
pnpm db:gateway:check     # signed SELECT through the cPanel gateway
pnpm dev                  # http://localhost:3000
```

Local development uses the **staging** MySQL database through the PHP gateway; nothing runs a local database. Never point `.env` at prod.

Private files use S3-compatible storage when `S3_*` is set. Without it, lesson sources are kept on local disk in `.staging/`; uploading models needs a real bucket.

The web app runs no AI. Lesson text, images and model work are queued as jobs for Leo and Mig (see [architecture](docs/architecture.md)).

## Database

MySQL on GoDaddy cPanel, reached only through the signed PHP gateway in [`cpanel-api/`](cpanel-api/README.md). Prisma still describes the schema ([`prisma/schema.prisma`](prisma/schema.prisma)); a custom driver adapter sends every query through the gateway.

- Fresh database: run `prisma/mysql/schema.sql`, then `cpanel-api/private/schema.sql`.
- Existing database: apply `prisma/mysql/upgrades.sql`.
- One-time copy from the old Supabase database: `pnpm db:migrate:mysql --dry-run` (see the gateway README).

## Checks

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## Deployment

Vercel builds `main` (`vercel.json`). Set the variables from `.env.production.example` in the Vercel project, with `DB_GATEWAY_ENV=prod`, then run `pnpm deploy:check` against a local `.env.production` copy.

Other docs: [annotation workspace](docs/ANNOTATION-WORKSPACE.md), [Sketchfab setup](docs/SKETCHFAB-OAUTH-REGISTRATION.md).
