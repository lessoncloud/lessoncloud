<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version may differ from your training data — APIs, conventions, and file structure included. Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# LessonCloud

npm workspaces monorepo. Work on `main`; change branches only when asked. Never commit or push unless the user asks for it
(user's request, 2027-01-01): leave finished work uncommitted and say so. Push only to `main` (user's request, 2027-01-01): each push of
another branch can start an unneeded build.

- `apps/web` — the Next.js app (pages, UI, and the `/api/v1` API in `server/`). A Railway service.
- `apps/admin-app` — the platform team's portal at admin.lessoncloud.app, a separate Railway service. Pages read through `secured()`, changes go through `run()` and `commit()`. See `docs/admin-app.md`.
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

- **Hosting (since 2027-01-02):** everything runs on Railway: services for web, admin, Academy and `scripts/daily-jobs` (03:00 UTC: newsletter, daily job, admin checks; see its README).
  The former host's code is gone; don't add it back. Trust only `X-Real-IP` for a visitor's address. Each service needs its own variables; don't paste `.env.local` (it holds localhost addresses).
- **Database (since 2026-12-23):** the `staging` gateway runs on a Windows server PC —
  `https://lc-db-server.lessoncloud.app/index.php` (workers: `/jobs.php`), database `lc_staging`,
  MySQL 26.10, set up from `cpanel/gateway/WINDOWS-SETUP.md`. It also serves the live site
  (lessoncloud.app on Railway: URL above, `DB_GATEWAY_ENV=staging`, the Windows staging secret).
  cPanel `lc_app` is set aside (GoDaddy's bot challenge blocked its gateway); don't suggest moving
  back unless asked. For DB issues, look at the Windows PC. As found on 2026-12-28: the live gateway
  is `D:\lessoncloud-gateway` (the `C:` copy is old), served by Apache 2.4 (XAMPP) as an automatic
  service on port 18765, with cloudflared also a service; requests run in parallel. Each query costs
  about 0.4–0.8 s, most of it the tunnel path.
  Local dev can skip the tunnel over ZeroTier (since 2026-12-28): the PC is `10.231.121.152`;
  `DB_GATEWAY_DIRECT_URL` (packages/db `db-gateway.ts`, dev only, private addresses only) is tried
  first after a 1.5 s connection check and falls back to `DB_GATEWAY_URL`. The AI service is
  `llm-server.lessoncloud.app` → PC `localhost:8080` (`LEO_DIRECT_URL` over ZeroTier, tools only).
  Since 2026-12-28 the Leo, MSS and Mig machines have fixed IPs and are meant to stay online; if one
  looks down, check that machine first.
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
  Since 2026-12-30 the public page, its link preview and the Pioneer Circle use a bold print collage (cobalt,
  tangerine, cream; rocket, jet engine, gears, leaf, columns), chosen by the user. An educator called the cartoon art
  childish, and the user rejected stock-photo looks and single-subject pictures; show a range of subjects.
- **Plans (2026-12-27):** Monthly USD plans Free $0 / 20,000 tokens, Plus $5 / 200,000 and Pro $15 / 500,000 with teaching Teams. One LessonCloud token equals one ledger credit. Rates live in apps/web/lib/free-credits.ts.
- **Publish reminders (since 2026-12-26):** `scripts/daily-jobs` calls `/api/v1/internal/publish-reminders`
  daily; it needs `CRON_SECRET` set in Railway, and is off without it.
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
  QR links carry `xr=ar|vr` (`apps/web/lib/xr-link.ts`) and open a full-screen start page (`xr-start.tsx`): scan, tap once, in (since 2027-01-01).
  Browsers refuse AR, VR and the motion sensor without a tap, so that tap can't be removed; load the model and the iPhone file before it.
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
  `/api/v1/auth/me?optional=true` on lessoncloud.app with credentials. The web app always allows both
  origins (`server/api/app.ts`). Its Admin Panel link gets the portal's address from
  `apps/web/lib/admin-origin.ts`; the web app has no admin pages of its own (removed 2026-12-30). Details: `docs/admin-app.md`.
- **Admin passkeys (since 2026-12-29):** they need the table from migration 02 with the `site` column (migration 14 adds it to an older table); without it the portal hides them and My access says so.
  localhost and the live portal share one database but not sign-in setups: a passkey works only at the address in its `site` column,
  and an authenticator only where it was set up (each portal has its own `ADMIN_AUTH_SECRET`). Recovery codes work at both. See `docs/admin-app.md`.
- **Lesson workspace (since 2026-12-28):** every prompt opens `/workspace/create` (full screen, no
  sidebar), `LessonWizard` in `apps/web/components/lesson-wizard.tsx`. It is one conversation: a
  question just gets an answer, a lesson request starts work at once, and a panel opens beside the
  chat only when there is something to pick or review. Only a missing class is asked for; goals,
  length, language and format get defaults the teacher can edit. The user does not want steppers,
  preference forms, or small cramped forms here. Clear prompts are recognised without AI by
  `promptIntent` in `packages/types/src/dto/lesson-wizard.ts`; without a topic (`lacksTopic`) Leo asks.
  A finished lesson shows there only as a compact preview (`lesson-preview.tsx`: cover, summary, parts)
  with Open lesson and Present; the user does not want the whole lesson shown in the chat.
  Chat history (`chat-history.tsx`) is on Home as Recent chats and opens from `/workspace?history=1`.
- **Simulations and pictures (since 2026-12-28):** a prompt on Home that asks for a simulation
  (`simulationRequest` in `lesson-wizard.ts` types) opens the Scene Builder, which builds it at once
  (`buildSimulationPath`). Lesson sections without a 3D model get up to two AI pictures
  (`learning-agent/pictures.ts`, visual kind `picture`, 400 credits each), stored as small WebPs in
  `learning_sources`. Read aloud uses the AI voice since 2026-12-29 (see Voice).
- **How Leo works (in the admin portal since 2026-12-29):** the harness map is admin `/ai`; the user does not want it on the public site.
  It shows everyone's AI requests of the last day (`apps/admin-app/server/ai.ts`, `lib/harness-requests.ts`) without what people
  wrote; lesson titles only for the administrator's own work. Boxes and examples are in `apps/admin-app/lib/harness-map.ts`;
  update it in the same change whenever an AI step, its order or its fallback changes. Set `trace` on `AiConfig` for steps of a longer job.
- **AI prompts (since 2026-12-29):** every prompt text lives in `packages/db/src/ai-prompts.ts`, never inline. Use `prompt(key, values)`
  and pass the result in `chat`'s `prompts`, so the version is recorded with the job. After changing a text bump its `version` and run
  `npm run prompts:lock`. Admin `/prompts` shows the history, compares, edits and rolls back (migration 13); without a choice there the
  code's text is used.
- **Lesson builds (since 2026-12-28):** Railway closes a request that is silent for 5 minutes, so
  `RUN_BUDGET_MS` stops AI work in time to save. An active `agent_turn` untouched for 6 minutes is
  expired. Three AI workers run on the database PC, and the AI service's speed varies tenfold; read
  AI answers leniently (`lesson-answers.ts`) rather than asking again.
- **Speed (since 2026-12-28):** each gateway call is an HTTPS round trip of about 0.5 s from a laptop.
  Put reads that go together in one `gatewayQuery([...])` and never add sequential queries to the
  sign-in check (`hydratePrincipal`) or `runAiJob`.
- **Conversation versus building (since 2026-12-28):** in the lesson planner a question is answered and
  changes nothing; only an explicit request changes an outline or a finished lesson, and the AI can
  never start a build (`settleIntent`, `nextLessonStep`, `converse`). Keep it that way.
- **Lessons without a 3D model (since 2026-12-28):** when nothing fits, the teacher can choose Continue without
  a model; explore sections then have `modelReference: null` and AI pictures fill in. Use `roleLabel()`
  so such a section isn't labelled "3D explore". Slide-design instructions go only to the calls that write
  slides: in the quiz call they made the AI write a whole lesson. Pictures start as soon as the section
  texts arrive, so a slow build still has time for them.
- **Simulation answers (since 2026-12-28):** Leo answers with one change per line, not JSON mode, which cut
  answers short. `readSceneAnswer`, `mergeSceneOps` and `lowerFormulas` (`packages/types/src/scene`) read them.
- **An outage is not a sign-out (since 2026-12-28):** when the server or database can't be reached,
  `refreshSession` throws a 503 (`SESSION_CHECK_UNAVAILABLE`) and the person stays signed in. Only a real
  refusal signs them out.
- **Terms, Privacy and Credits (since 2026-12-27):** public pages `/terms`, `/privacy` (India's DPDP Act
  2023; minimum age 13, under-18s need parent/guardian or school consent) and `/credits` (Sketchfab thanks,
  "", no implied partnership), built on `apps/web/components/legal/`. The
  version is `TERMS_VERSION` in `apps/web/lib/legal.ts`; sign-up (`/auth/individuals`, `/auth/learners`,
  `/auth/google/complete`) refuses without the current version ticked (`TERMS_REQUIRED`) and records it in
  the audit log. Login has no checkbox. Plan, refill and Pioneer numbers on `/terms` come from the code
  constants; when rules change in substance, update the text, add a change-log line and bump the version.
  Governing law is India; MotionWave Studios' registration details and a court city are still to be added.
- **Academy hosting (since 2026-12-28)** Approved Pioneers can host workshops and confirm Day 2 completion. The first attendee completion pays the Pioneer host 5,000 credits once per workshop via `workshop-reward:<workshopId>`. See `docs/ACADEMY.md`.
- **Cover pictures (since 2026-12-28):** lessons and simulations get an AI cover (`thumbnail.cover` 1.1.0; lessons go through a text
  step that describes the topic's objects first, never children or posed people,
  `apps/web/server/api/lib/thumbnails.ts`) the first time they are saved: 1024×576 WebP, best quality
  under 1 MB (about 25 KB), stored base64 in `content_thumbnails` (migration 08), served by
  `GET /api/v1/thumbnails/:type/:id` (lesson or release id; public once on Discover). Charged
  `THUMBNAIL_CREDITS` (100) after saving; owners redraw from the publish dialog or the My scenes card.
  Existing items are filled free by `apps/web/scripts/backfill-thumbnails.mts`.
- **Emails (since 2026-12-28):** every email the platform sends is a template in
  `packages/db/src/email-templates.ts` (wording, values, button, branded HTML renderer). Admins view,
  edit or switch them off at admin `/emails` (permission `emails.manage`); edits live in
  `email_templates` (migration 11) and reach senders within a minute. Web sends through
  `sendTemplateEmail` in `apps/web/server/api/lib/emails.ts`, admin through `apps/admin-app/server/mail.ts`
  (needs the `Microsoft_Graph_API_*` settings on the admin service). A new email = a new
  template there plus its trigger; codes are `required` and can't be switched off.
- **Old Sketchfab textures (since 2026-12-29):** some GLBs use `KHR_materials_pbrSpecularGlossiness`, which three.js
  dropped, so they showed without colour. Every `GLTFLoader` must go through `withSpecularGlossiness`, and
  every drei `useGLTF` takes `extendDreiLoader` as its fourth argument (`apps/web/lib/gltf-specular.ts`).
- **Simulation builder saving and sharing (since 2026-12-29):** Save writes to the database; leaving with unsaved
  changes asks first. Share holds Public link, Public listing, Library and Export. A public listing is
  `metadata.listed` on the scene and always has a link (`shareNonce`); turning the link off removes it too.
  Listed simulations show on `/learn/discover` and the Experience Gallery
  (`apps/web/server/api/lib/public-simulations.ts`).
- **Loading placeholders (since 2026-12-29):** the user wants skeletons (`apps/web/components/skeletons.tsx`) only for
  server content inside a page, never for the sidebar, top bar or page frame. Sections must not appear
  late and push the page down.
- **Quickstarts (since 2026-12-29):** 50 templates in `apps/web/lib/quickstarts.ts`, chosen by the teaching profile
  (lecturers don't get school lessons) and shuffled on each load and sign-in. Prompts must start at once
  (`quickstarts.test.ts`); pictures come from `apps/web/scripts/draw-quickstarts.mts`.
- **AI labels (since 2026-12-29):** Leo looks at a picture of the model first and fills in topic, audiences (several
  allowed) and number of labels, with three ideas to choose from (`studio.labels`).
- **Voice (since 2026-12-29):** every Read aloud goes through `useVoice()` / `<ListenButton>` (`apps/web/lib/voice.tsx`): AI voice
  through `POST /voice` (the AI worker's `speech` job), the device's voice as fallback. Never call `speechSynthesis` elsewhere. Shared
  recordings are in `voice_clips` (migration 12). There is no speech-to-text service, so the site can't listen. People pick a voice for each language in Settings > Voice
  (`users.learning_profile.voices`); a listener's own choice comes first,
  then the lesson's (`definition.voice`, set in the lesson editor, carried by the `LessonVoice` context), then the standard voice.
  Leo's rewrites keep it; students get a change when the lesson is published again. The price stays 20 credits per 1,000
  characters (confirmed by the user 2026-12-29).
- **Simulation progress (since 2026-12-29):** the build screen shows Leo's real steps, never timed ones. The AI worker streams
  answers for jobs with `progress: true` and posts the text so far to `jobs.php`; `sceneProgress` reads it. Changes to
  `worker.php` or `jobs.php` must be copied to the database PC by hand and the three workers restarted.
- **Slide labels (since 2026-12-29):** show a slide's `step` only through `slideLabel()`; learners must never see layout or
  planning names ("Hero visual"). Leo writes a topic label for each new slide.
- **3D Model Lab (since 2026-12-29):** called Model Lab until 2026-12-31; its card on Home says "3D Models" (user's choice). `/workspace/model-lab` is the list of the person's models; importing is `/workspace/model-lab/new`.
- **3D tools hide the sidebar (since 2026-12-29):** 3D Model Lab, Build Simulation and Experience Gallery open with the sidebar
  collapsed to its icon rail; the person's own setting returns on leaving (`agent-workspace-shell.tsx`).
- **Textbooks (RAG, since 2026-12-29):** retrieval only; the user does not want the platform to embed or save anything in the library.
  Lessons for Class 1 to 12 send a `library` search (`apps/web/server/api/lib/textbooks.ts`) with the outline and writing calls; the AI service adds
  the passages. Board: the request, then the lesson being changed, then the teaching profile. Never substitute another board's books. The
  worker returns the pages used as `books`, shown on admin `/ai`. The worker's AI key needs the permission Embeddings.
- **Editing simulation objects (since 2026-12-29):** simulation entities are selected like scene parts (list or click; the editor
  keeps them as `sim:<id>`) and use the same move/rotate/scale tools. While one is dragged, `Effects.grab/release`
  (`apps/web/lib/sim/runtime.ts`) keeps its animation out of the saved position. Moving an orbiting object moves the orbit's
  centre; one that follows a path can't be moved. Colours are in `components/sim/entity-inspector.tsx`; an imported model's
  colour is a `modelEdits` entry. Hand edits must not reset the sliders (`simValues` in `experience-studio.tsx`).
- **Layout rules (since 2026-12-29):** cards stacked on a page get one gap from their container (`gap`), never margins on some of them.
  Don't put `overscroll-behavior: contain` on a scroll area inside a page: with a short list it stops the page scrolling. It is for
  dialogs and drawers. Check pages at 1280x640 and 390 px wide. Main buttons use `primaryAction` from `learning-ui.tsx`: `action` plus
  `bg-brand` gives white text on white. An AI error sits next to the prompt, says what is safe and offers Try again.
- **Admin account controls (since 2026-12-29):** the Accounts list has Add credits and Suspend/Restore on each row; the account page adds Remove
  credits, Message and the credit history. Ledger keys are `admin-grant:<eventId>` and `admin-remove:<eventId>`, written by
  `apps/admin-app/server/credits.ts`, which repeats the plan allowances of `apps/web/lib/free-credits.ts`: change both together.
- **Team alerts (since 2026-12-31):** `raiseAlert` (`packages/db/src/team-alerts.ts`) emails administrators, once per kind in a quiet period. The code
  that meets a problem raises it (`alertTeam` in web `lib/team-alerts.ts` and admin `server/mail.ts`); nothing polls, except the admin app's daily
  `/api/cron/checks`, which needs `CRON_SECRET` there and looks for the daily job's `platform.daily_job.completed` record. A new part of the
  daily job adds its name to `failed` when it fails.
- **Privacy requests (since 2026-12-31):** admin `/privacy` (table from migration 15); erasure is `packages/db/src/privacy.ts`, run by the daily job 14 days
  after an administrator schedules it. A new table or column that holds personal data must be added to `eraseStatements` there and to `PARTS` in
  `apps/admin-app/server/privacy.ts`. Contact page messages (`feedback` rows with `feature='contact'`) have no account id and are matched by email. By the user's decision, an erased person's public lessons leave the public list and stay stored without the
  author's identity; product text and emails don't mention it, and must not claim that every lesson is deleted. The `users` row stays, anonymised.
- **Lesson takedowns (since 2026-12-31):** the newest `platform.lesson.taken_down` or `platform.lesson.publish_allowed` event on a lesson's
  versions decides whether it may be public. Every path that makes a lesson public must call `assertPublishAllowed` before writing. Takedowns
  repeat the refill take-back of `lesson-refill.ts` in `apps/admin-app/server/credits.ts`: change both together. The admin sidebar says
  Live data unless `ADMIN_TEST_DATA=true`, because the live site's gateway is named `staging`.
- **Lesson editor panels (since 2026-12-29):** the user wants this editor flexible. The outline, slide list, slide options and assistant are resized,
  closed and reopened through `apps/web/lib/editor-panels.ts` and `<PanelHandle>`, and remembered in the browser; Focus closes them all.
  The slide gets the most room. Children of the scrolling middle column need `flex-shrink: 0`, or they are squashed and cut off with
  no scrollbar. On phones the whole editor is one scrolling page.
- **Sources and learning pictures (since 2026-12-29):** a lesson must say what it is made from: `definition.references` (textbook pages from the
  AI worker's `books`; 3D model credits filled in by `validatePlan` on each save), shown by `<LessonReferences>` in the editor, Study and the
  public lesson. My sources lists everything used (`GET /learning/used-assets`, `collectUsed` in `packages/types`). The user wants AI pictures
  to teach, not decorate: `parts`, `steps` or `compare`, with names as page text, never drawn. Vision answers can't be trusted on their own:
  told the name, the model agrees with a wrong point, so keep the blind check (`pictures.verify`). All pictures are shown at 16:9.
- **My material (since 2026-12-30):** documents are read in the browser (`apps/web/lib/document-text.ts`, `source-upload.ts`)
  and only their words are saved, so uploads need no file storage; images are WebPs in the row's `metadata.data` (never list it); links are read
  at once by `server/api/lib/web-page.ts`, which refuses private addresses. Every failure must tell the person what to do. `web-page.ts` opens only
  the addresses a person adds; searching the web is on the branch `feature/web-search`. Lessons made while testing it have
  sources of kind `web`, so the code on `main` reads and shows them; don't remove that.
- **JSON in raw queries (since 2026-12-29):** MySQL returns `JSON_EXTRACT`/`JSON_ARRAYAGG` values from `$queryRaw` already read; `JSON.parse`
  on them throws. Only parse when `typeof value === 'string'`, or select `CAST(... AS CHAR)`.
- **`npm install` and Prisma (since 2026-12-29):** `packages/db/scripts/generate-client.mjs` generates the client only when the schema or the
  Prisma version changed. If it says a program has the client open, stop the dev servers and run it again. Use Node 20 to 24.
- **Browser notifications (since 2026-12-30):** off until a person switches them on, per device (Settings > Notifications, or "Notify me when it's ready"
  beside a build). The device shows them itself while LessonCloud is open in a tab; there is no push service and no table. Work with a task id
  calls `useWatchJob()`, work that ends on its own page calls `useNotify()` (`apps/web/lib/browser-notify.ts`), and every new row in `notifications`
  is announced by itself. Wording is in `notify-messages.ts`. `public/notify-sw.js` only shows and opens them; keep page requests out of it.
- **Content reports (since 2026-12-31):** Report on public lessons and shared simulations or models saves to `content_reports` (migration 16) through
  `packages/db/src/content-reports.ts`; admin `/reports` takes down or dismisses. Every path that shares a simulation or model publicly must call
  `assertSharingAllowed` (`model-shares.ts`), as lessons do with `assertPublishAllowed`. The text of a 5xx error is hidden from people unless the
  `AppError` has `expose: true`.
- **Admin roles (since 2026-12-31):** Administrator, Moderator and Support (`apps/admin-app/lib/permissions.ts`). The user's limits for Support: view accounts,
  handle feedback and sign people out, but never change credits, plans, roles or suspensions. A new admin page or action needs its own permission check and
  must hide its buttons and links from roles without it. The web app's older panel is gone.
- **Plan requests and end dates (since 2026-12-31):** no payment provider yet. The pricing page sends `POST /plan-requests`; admin `/plans` (permission
  `plans.manage`) activates or renews by hand, with `subscriptions.provider='manual'` and `period_end`. The daily job reminds people 7 days before and moves
  them to Free at the end (`packages/db/src/plan-requests.ts`); `provider='pioneer'` plans still end in `pioneerUpkeep`.
- **Second approval (since 2026-12-31):** more than 100,000 credits for one person in a day, announcements to everyone and AI prompt changes wait for another
  administrator (`apps/admin-app/server/approvals.ts`, table `admin_approvals`, migration 17). The change itself is in `changes`, shared by the direct
  and the approved path. A new risky action goes through `requestApproval`; never add a way around it, except going back to a built-in prompt.
- **Protected audit copy (since 2026-12-31):** a trigger copies `platform_events` to the database `lc_audit`, which `lc_stage_rw` may only read (migration 18, checked by
  `packages/db/src/audit-copy.ts`). Never update or delete `platform_events` rows, except failed sign-ins, unsent alerts and `eraseStatements`; anything else raises an alert.
  A new details key that holds a name, email or free text goes in the migration's list and in `KEPT` together. A new page that shows one person's data calls `recordView`.
- **Student consent (since 2026-12-31):** students aged 13 to 17 sign up but stay closed until a parent or guardian agrees through an emailed link (`/guardian`);
  institutions confirm it when they invite a Learner. Records are in `guardian_consents` (migration 19, `packages/db/src/guardian-consent.ts`).
  `learning_profile.guardianConsent` repeats the status for the sign-in check: write both together, and never drop that key from a profile. A closed account
  gets 403 `GUARDIAN_CONSENT_REQUIRED` everywhere except routes using `authenticateWaiting`. Accounts made before this were not asked and still work.
- **AI costs (since 2026-12-31):** admin `/ai-costs` reads the credit ledger (`apps/admin-app/server/ai-usage.ts`): credits, not money, because the AI runs on
  our own PC. The admin daily check raises `ai_usage` for unusual use. A new `feature` label or charge key needs a name in `apps/admin-app/lib/ai-features.ts`.
- **Feedback as support (since 2026-12-31):** a message is the `audit_logs` row `feedback.submitted`; its owner, priority, replies and internal notes are in
  `feedback_cases` and `feedback_messages` (migration 20, `apps/admin-app/server/feedback.ts`). All three admin roles may reply. What is written stays out of the
  audit log. The admin sidebar is `position: fixed` on every page (user's request); keep the page content beside it with its left padding.
- **Service controls (since 2026-12-31):** admin `/service` pauses features or turns on maintenance mode through `platform_switches` (migration 21,
  `packages/db/src/platform-switches.ts`); the web app applies them in `server/api/lib/switches.ts` and covers the site with `maintenance-gate.tsx`. New AI, upload,
  sign-up or public-sharing paths must respect them (`aiConfig`, `assertFeatureOn`, the route list). They act without a second approval, on purpose: they are for emergencies.
- **Backups (since 2026-12-31):** `cpanel/gateway/worker/backup.php` runs daily on the database PC and records in `backup_runs`; it must be set up there by hand
  (`WINDOWS-BACKUP-SETUP.md`). Before this no backup existed in the project. The System page and the admin daily check watch it.
- **Analytics (since 2026-12-31):** admin `/analytics` (`apps/admin-app/server/analytics.ts`) reads what already exists. A `sessions` row is made at each sign-in and renewal and is
  the only record of the days someone used LessonCloud: never purge old rows without replacing that. A Pioneer's free Plus is not a paid plan.
- **Academy in the admin portal (since 2026-12-31):** admin `/academy` manages workshops, certificates and hosts. Cancelled workshops, withdrawn certificates and stopped hosts are
  audit events (`packages/db/src/academy-decisions.ts`, newest wins), checked by every web Academy route: a new route that changes or shows one must call `decided()`. Never move a
  workshop to another host after its reward was paid: the ledger key is unique per person, so it would pay again.
- **Bulk changes, exports and scheduled announcements (since 2026-12-31):** the Accounts list changes up to a page of people at once through `apps/admin-app/server/bulk-actions.ts`, which
  calls the single-account action for each, so every rule, audit event and email still applies; credits for a group stop at 100,000 in all. Announcements with a time wait in
  `scheduled_announcements` (migration 22, `packages/db/src/announcements.ts`) and are sent when anyone's notifications are next read, because nothing here runs every minute.
- **Personal accounts (2026-12-31):** Keep workspace terminology out of signup and personal navigation for now. Preserve existing tenant IDs, account switching and links.
  Teachers and students share the sidebar and breadcrumb: call that area LessonCloud, never "Learning", which makes no sense to teachers (user's correction).
- **Welcome video (since 2026-12-31):** new teachers see it once over Home (`FirstVisitWelcome` in `apps/web/components/welcome-video.tsx`); the account remembers it in
  `learning_profile.welcomeSeenAt` (`GET /auth/welcome`, `POST /auth/welcome/seen`). Accounts made before 2026-12-31 and students don't get it. Help replays it, and the landing page
  shows it in `landing-film.tsx`. Files are in `apps/web/public/welcome/`: new footage gets a new file name, and its part times go in `lib/welcome-video.ts`.
  Contact us belongs in the public top menu and the main footer links, not only in the small legal line (user's request).
- **Public header and footer (since 2026-12-31):** every public page, Explore included, uses `MarketHeader` and `MarketFooter` unchanged (user's request); their only styles are in
  `apps/web/components/market-shell.css`. Put them outside the page's own padded wrapper and never restyle them from a page.
- **New Year wish (since 2027-01-01):** the landing page's first banner (`new-year-wish.tsx`) shows until the end of 15 January 2027 in India (`lib/new-year.ts`),
  then goes by itself because the page is redrawn every hour. The numbers, planet and moon must keep moving (user's request).
  After that, the component, its test and the `2027-*` files in `public/new-year/` can be deleted, but keep `email-banner-v2.jpg`: sent emails load it. The email is the
  template `new_year_2027`; nothing sends it by itself. Its banner shows our values, not the 3D 2027 (user's request). A template's `banner` picture must be live on lessoncloud.app before the email is sent.
- **Product activity (2027-01-01):** migration `23_db_migration_activity.sql` is verified on lc_staging. Admin Analytics → Product activity uses service counts plus optional teacher browser events. Keep the event list closed, exclude learner browser activity and never record prompts, URLs or file contents. See `docs/admin-app.md`.
- **Acquisition and alerts (2027-01-01):** public arrivals are independent daily category totals in activity_daily_stats. Admin daily checks use frictionSignals for signup, PDFs, builds and optional lesson activity. See docs/admin-app.md.
- **Weekly newsletter (since 2027-01-01):** “Plan Your Week”, admin `/newsletters` (migrations 24 and 25, `packages/db/src/newsletter.ts`). Leo drafts it from Thursday for Monday at the UTC time saved in Admin (initially 02:30 UTC, 8 am IST). The latest platform.newsletter.scheduled event stores the default.
  The database PC asks the site every minute on Mondays whether one is due (`worker/newsletter.php`, its own config file); Railway's schedules run at most every 5 minutes. Times display in IST, Mig draws the banner, and nothing is
  sent until an administrator approves it. Opt-in only, never for under-18s. By the user's decision people unsubscribe only in their signed-in account (Settings > Notifications), not with one click from the email, and are
  then asked why. Leo never writes product news, and lesson authors aren't named. Monthly, then daily (at about 50 requests) come later; at about 1,000 subscribers move to a bulk email service.
- **Notification settings (since 2027-01-01, user's request):** every switch is in Settings > Notifications (`notification-settings.tsx`); the Notifications page shows only notifications. Home asks people to switch browser
  notifications on after each sign-in (`notification-ask.tsx`) until they do or say No thanks; closing it waits for the next sign-in. The answer is kept per device.
- **Campaigns (2027-01-01):** Admin Analytics → Campaigns creates public links and QR codes. Definitions are platform.campaign.created events. Migration 23 stores only aggregate campaign totals. Teacher conversions use a tab-scoped receipt. See docs/admin-app.md.
- **Editors need a bigger screen (since 2027-01-01, user's request):** phones only view. Build Simulation, 3D Model Lab and adding labels in a lesson show `<BiggerScreen>`
  (laptop, PC or tablet); a saved simulation or model opens in its viewer instead. `useEditorRoom()` (`apps/web/lib/small-screen.ts`) decides. A laptop window made narrow
  covers the open editor and never closes it, so unsaved work stays. The lesson text editor still works on phones.
- **Errors (since 2027-01-02, user's request):** never show the browser's or server's raw words, and never push a page down with an error bar. Three shapes in
  `apps/web/components/ui/problem.tsx`: `LoadProblem` in the place of what didn't load, with Try again; `ActionProblem` floats when a click or save fails; `InlineProblem`
  beside a form's button (`Notice error` is the same). A lost connection is announced once by `connection-notice.tsx`, which reloads what failed when it's back. Requests outside
  `apiFetch` go through `answered()` (`lib/api.ts`). Academy has its own copies in `components/feedback.tsx` and `lib/connection.ts` (a test keeps that file equal); admin uses `components/problem.tsx`.
- **Saving Sketchfab models (since 2027-01-02):** the server downloads, converts and stores one model at a time for everyone (`server/api/lib/one-at-a-time.ts`), and
  `sketchfabArchiveToGlb` unpacks straight into the finished file: several large models at once probably ran the web service out of memory. Keep both.
- **3D models kept in the browser (since 2027-01-02, user's request):** `apps/web/lib/model-browser-cache.ts`. Load a GLB through `openModel()` or a `withSpecularGlossiness` loader, never a plain
  `fetch`. Signed-in people only; the server is asked for access on each opening, and signing in or out clears it. It relies on a model's file never changing under its id: a new file needs a new id.
  Size, Clear and the reminder limit (300 MB unless changed) are in Settings > Your Data.
