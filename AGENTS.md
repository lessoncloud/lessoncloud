<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version may differ from your training data — APIs, conventions, and file structure included. Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# LessonCloud

npm workspaces monorepo. Work on `main`; change branches only when asked.

- `apps/web` — the Next.js app (pages, UI, and the `/api/v1` API in `server/`). Deployed to Vercel with Root Directory `apps/web`.
- `packages/types` (`@lessoncloud/types`), `packages/storage` (`@lessoncloud/storage`), `packages/db` (`@lessoncloud/db`: Prisma schema, client and the MySQL gateway adapter). Packages export TypeScript source; the app transpiles them.
- `cpanel/` — what runs on cPanel: the PHP SQL gateway (`cpanel/gateway`) and the MySQL schema (`cpanel/database`).
- `scripts/` — repository-level tasks (gateway check, Supabase → MySQL migration, deployment check).

Rules:

- The app reaches MySQL only through the signed gateway. Never give its secret to Leo or Mig; they use `jobs.php`.
- No AI runs in the web app, and it holds no AI key. Each AI call is queued in the `jobs` table (`ai_enrichment` queue, see `apps/web/server/api/lib/ai.ts`); the AI worker on the database PC (`cpanel/gateway/worker`) claims it through `jobs.php`, calls the AI service (`API.md`) and posts the answer back.
- For any code change that changes AI service behavior, prompt text, model routing, generation inputs/outputs, validation, or generated-content structure, update `docs/AI-SERVICES-VERSIONING.md` and its version registry in the same change. Stamp persisted generated content with provenance where the schema supports it; keep editor-format versions separate from AI/content versions. Preserve existing content and queued-job compatibility unless a migration is explicit.
- One `.env.local` at the repository root. Never commit it.
