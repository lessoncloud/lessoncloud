<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version may differ from your training data — APIs, conventions, and file structure included. Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# LessonCloud

npm workspaces monorepo. Work on `main`; change branches only when asked.

- `apps/web` — the Next.js app (pages, UI, and the `/api/v1` API in `server/`). Deployed to Vercel with Root Directory `apps/web`.
- `apps/admin-app` — the platform team's portal at admin.lessoncloud.app, a separate Vercel project. Pages read through `secured()`, changes go through `run()` and `commit()`. See `docs/admin-app.md`.
- `packages/types` (`@lessoncloud/types`), `packages/storage` (`@lessoncloud/storage`), `packages/db` (`@lessoncloud/db`: Prisma schema, client and the MySQL gateway adapter). Packages export TypeScript source; the app transpiles them.
- `cpanel/` — what runs on cPanel: the PHP SQL gateway (`cpanel/gateway`) and the MySQL schema (`cpanel/database`).
- `scripts/` — repository-level tasks (gateway check, Supabase → MySQL migration, deployment check).

Rules:

- The app reaches MySQL only through the signed gateway. Never give its secret to Leo or Mig; they use `jobs.php`.
- No AI runs in the web app, and it holds no AI key. Each AI call is queued in the `jobs` table (`ai_enrichment` queue, see `apps/web/server/api/lib/ai.ts`); the AI worker on the database PC (`cpanel/gateway/worker`) claims it through `jobs.php`, calls the AI service (`API.md`) and posts the answer back.
- For any code change that changes AI service behavior, prompt text, model routing, generation inputs/outputs, validation, or generated-content structure, update `docs/AI-SERVICES-VERSIONING.md` and its version registry in the same change. Stamp persisted generated content with provenance where the schema supports it; keep editor-format versions separate from AI/content versions. Preserve existing content and queued-job compatibility unless a migration is explicit.
- One `.env.local` at the repository root. Never commit it.

## Shared agent memory

Claude Code and Codex both read this section. Record durable project facts and the user's working
preferences here (not in a tool's private memory), dated, one bullet each. Update or delete a bullet
when it stops being true. Never put secrets here.

- **Database (since 2026-12-23):** the `staging` gateway runs on a Windows server PC —
  `https://lc-db-server.lessoncloud.app/index.php` (workers: `/jobs.php`), database `lc_staging`,
  MySQL 26.10, set up from `cpanel/gateway/WINDOWS-SETUP.md`. It also serves the live site
  (lessoncloud.app on Vercel: URL above, `DB_GATEWAY_ENV=staging`, the Windows staging secret).
  cPanel `lc_app` is set aside (GoDaddy's bot challenge blocked its gateway); don't suggest moving
  back unless asked. For DB issues, look at the Windows PC.
- **Database migrations (since 2026-12-26)** Explain proposed database changes and their impact.
  The user executes all migrations, including schema changes, data backfills and corrections.
  Provide the SQL and a read-only verification query. Wait for the user's result before relying on
  the change. Save each migration as
  `cpanel/database/migrations/NN_db_migration_<name>.sql` (next number = highest + 1), show the SQL
  in the reply, and don't apply DDL yourself — the gateway user `lc_stage_rw` has only
  SELECT/INSERT/UPDATE/DELETE. Start with `USE lc_staging;`, make it rerunnable (`IF NOT EXISTS`),
  use MySQL syntax (not MariaDB-only `ADD COLUMN IF NOT EXISTS`), and keep `schema.sql` and
  `packages/db/prisma/schema.prisma` in step. `mysql` isn't on PATH on that PC; open it with
  `& (Get-ChildItem "C:\Program Files\MySQL\MySQL Server*\bin\mysql.exe")[0].FullName -u root -p`.
- **Publish & Refill (since 2026-12-27, replaces the flat 5,000 publish reward):** a lesson public
  on Discover earns back the credits its AI work used. Charges carry `credit_transactions.lesson_plan_id`
  (the lesson, or the task building it until the lesson exists). Publishing creates a pending
  `credit_refills` row held `REFILL_HOLD_DAYS` (14); the daily cron and a credits view release it
  (ledger `refill:<id>`, grant). Leaving Discover cancels pending and takes released back
  (`takeback:<id>`); what the balance can't cover goes to `credit_debts`, paid from later refills.
  Free accounts get at most `FREE_REFILL_MONTHLY_CAP` (100,000) a month. Old `publish-reward:` grants
  count as already refilled. Code: `apps/web/server/api/lib/lesson-refill.ts`; constants in
  `apps/web/lib/free-credits.ts`.
- **LessonCloud Pioneers (since 2026-12-27):** rules and constants in `apps/web/lib/pioneers.ts`; API
  `apps/web/server/api/modules/pioneers/routes.ts` (`/pioneers/me|profile|apply|circle`); pages
  `/workspace/pioneers` (join page, or the Pioneer Circle for members) and `/workspace/pioneers/profile`.
  Apply needs the teaching-profile basics plus one lesson public on Discover. Admins approve at
  admin `/pioneers`: next number, `pioneer-welcome:<userId>` 30,000 credits once, and on Free,
  Plus for 60 days (`subscriptions.provider='pioneer'`, reverted by the daily cron). Passport
  completion pays `passport-reward:<userId>` 5,000 once. The daily cron flags members inactive 30
  days and removes them 21 days later. Art in `apps/web/public/pioneers/` (made with the Codex CLI).
- **Plans (2026-12-27):** Monthly USD plans Free $0 / 20,000 tokens, Plus $5 / 200,000 and Pro $15 / 500,000 with teaching Teams. One LessonCloud token equals one ledger credit. Rates live in apps/web/lib/free-credits.ts.
- **Publish reminders (since 2026-12-26):** Vercel Cron calls `/api/v1/internal/publish-reminders`
  daily (`apps/web/vercel.json`); it needs `CRON_SECRET` set in Vercel, and is off without it.
- **AI credit metering (since 2026-12-26):** every AI call is charged to the person who caused it.
  Prices live in `apps/web/lib/credit-rates.ts`; the ledger code is `apps/web/server/api/lib/credit-ledger.ts`.
  Inline `chat()` calls are charged per token (`ai:<feature>:<jobId>`, `usage`); Leo tasks get a fixed
  charge when queued (`task:<id>`) and a refund if they fail (`refund:<id>`, `adjustment`). New AI call
  sites must pass the principal to `aiConfig` and a `feature` label to `chat`.
- **Scene Builder simulations (since 2026-12-26):** `project.sim` is a data-only simulation layer
  (schema, safe formula evaluator, change list, checker, examples in `packages/types/src/scene`,
  imported as `@lessoncloud/types/scene`). The browser draws it (`apps/web/components/sim`); the AI
  edits it through `POST /learning/scenes/author` (service `scene.author`), answering with changes,
  never code. New behaviours or components go in the schema/catalogue and the renderer together.
  Tests that import `@lessoncloud/types/scene` statically from `apps/web` fail under `tsx`; test
  shared logic in `packages/types` instead.
- **VR and AR (since 2026-12-27, branch `feature/vr-ar`):** shared toolkit in `apps/web/components/xr/`
  (`@react-three/xr`). A viewer calls `useXRKit()`, wraps its canvas content in `<XRStage>` and shows
  `<XRButtons>` / `<XROverlay>`. Used by `ExperiencePlayer`, `ModelViewer` and the Discover viewer.
  Page elements can't show in a headset: `SceneLabel` takes an `xr` prop and draws a 3D tag instead;
  panels are canvas textures (`XRPanel`). Content marked `userData.xrIgnore` is left out of fitting.
  iPhone Cardboard is split-screen stereo with the motion sensor; iPhone AR is a USDZ export to Quick
  Look. `next.config.ts` sends `Permissions-Policy: xr-spatial-tracking=(self)` and allows
  cdn.jsdelivr.net for controller models. The library's emulator is off; test on a laptop with
  Meta's Immersive Web Emulator extension, or `iwer` with `installRuntime({ forceInstall: true })`.
- **Colleges and universities (since 2026-12-27, branch `feature/vr-ar`):** the platform targets
  school teachers and college/university lecturers. `flowBandFor` (in
  `packages/types/src/dto/lesson-wizard.ts`) returns `'6–8' | '9–12' | 'higher'`; `parseLessonPrompt`
  reads degree names, "2nd year B.Sc" and "Semester N". Teaching profiles have an `institution`
  (school/college/university/coaching/other), role `lecturer` and class size `over_100`
  (migration 06); `apps/web/lib/pioneers.ts` holds the lists and `isHigherEd()`. Prompts say
  "school, college or university"; `lesson.content` 1.5.0, `lesson.outline` 1.2.0.
- **Shared sign-in (since 2026-12-27):** web sets `vs_access`/`vs_refresh` on `COOKIE_DOMAIN`
  (`.lessoncloud.app` in production) when set. Admin reads `vs_access` with the web app's
  `JWT_ACCESS_SECRET` to offer "Continue as …", but still asks the authenticator code/passkey and
  keeps its own `__Host-lc_admin` session. Academy has no session: its header calls
  `/api/v1/auth/me?optional=true` on lessoncloud.app with credentials. Both admin and academy
  origins must be in the web app's `CORS_ORIGINS`. Details: `docs/admin-app.md`.
- **Lesson workspace (since 2026-12-28):** every prompt opens `/workspace/create` (full screen, no
  sidebar), `LessonWizard` in `apps/web/components/lesson-wizard.tsx`. It is one conversation: a
  question just gets an answer, a lesson request starts work at once, and a panel opens beside the
  chat only when there is something to pick or review. Only a missing class is asked for; goals,
  length, language and format get defaults the teacher can edit. The user does not want steppers,
  preference forms, or small cramped forms here. Clear prompts are recognised without AI by
  `promptIntent` in `packages/types/src/dto/lesson-wizard.ts`; without a topic (`lacksTopic`) Leo asks.
  A finished lesson is shown there (`lesson-preview.tsx`, the real slide deck) with Open lesson.
  Chat history (`chat-history.tsx`) is on Home as Recent chats and opens from `/workspace?history=1`.
- **Harness map (since 2026-12-28):** `/harness` is a separate page; the user wants it kept out of the
  product, so nothing links to it. It lists the person's real requests of the last day, each with its
  path on the graph and a timeline (`lib/harness-requests.ts`, from `GET /learning/harness/requests`).
  Messages come from a lesson open in another tab (`lib/harness-trace.ts` over a BroadcastChannel);
  wrap new wizard requests in `traced()`, and set `trace` on `AiConfig` for steps of a longer job.
  Boxes and examples are in `lib/harness-map.ts`; update it in the same change whenever an AI step,
  its order or its fallback changes.
- **Lesson builds (since 2026-12-28):** they run inside a web request that the host ends after 300 s, so
  `RUN_BUDGET_MS` stops AI work in time to save. An active `agent_turn` untouched for 6 minutes is
  expired. Three AI workers run on the database PC, and the AI service's speed varies tenfold; read
  AI answers leniently (`lesson-answers.ts`) rather than asking again.
- **Speed (since 2026-12-28):** each gateway call is an HTTPS round trip of about 0.5 s from a laptop.
  Put reads that go together in one `gatewayQuery([...])` and never add sequential queries to the
  sign-in check (`hydratePrincipal`) or `runAiJob`.
- **Conversation versus building (since 2026-12-28):** in the lesson planner a question is answered and
  changes nothing; only an explicit request changes an outline or a finished lesson, and the AI can
  never start a build (`settleIntent`, `nextLessonStep`, `converse`). Keep it that way.
