# Hosted platform

Deployment prepared on 5 December 2026 from `codex/self-hosted-agent-harness`.

| Component | Target |
| --- | --- |
| Web | https://void-space-aditya-8ee6.vercel.app |
| API | https://api-production-db787bb2.up.railway.app |
| Railway project | `a4e2859f-06e0-4e75-9cd4-505a42bc49dc` |
| Supabase project | `bjgsygaekxukrgdezntk` |
| Private bucket | `void-space-private` |

The browser uses `/api/v1` on the Vercel origin. Next.js forwards API requests to Railway, so application session cookies stay on the web origin. Vercel receives no database, JWT, AI-provider, or S3 secrets. Railway has separate API and worker services plus Redis. Both runtime services use Supabase Postgres and private S3-compatible storage.

Supabase authenticates passwords and Google identities. The backend retains its existing short-lived HTTP-only application sessions and tenant/role authorization. The application binds accounts to the Supabase UUID; a shared email alone does not establish account ownership. Google uses PKCE plus a browser-bound state cookie. Google client credentials are configured in Supabase, not in the frontend.

## Pilot authentication

The owner requested password signup without confirmation emails and Google sign-in because no sending domain is available. Supabase email auto-confirm is enabled for this pilot. Google login has passed the hosted browser flow. This does not prove ownership of a password account's email address. Password-reset emails and Resend delivery are not configured. Add and verify a sending domain before enabling email confirmation/recovery for general availability.

Google's registered redirect URI is `https://bjgsygaekxukrgdezntk.supabase.co/auth/v1/callback`. Supabase returns the browser to `https://void-space-aditya-8ee6.vercel.app/api/v1/auth/google/callback` with state and a one-use code. The callback path is allowlisted in Supabase.

## Database and files

All 32 Prisma migrations were applied to the new Supabase database. Runtime connections use `void_app.<project-ref>` and `void_platform.<project-ref>` on the session pooler; migration credentials are never installed on runtime services. The RLS installer validates existing role privilege attributes before issuing credentials. Its function-owner CREATE grant is revoked in the same transaction. No demo seed was run: the role catalog is installed by migration.

Files remain private. Server-authorized routes stream them to the caller. With `STAGING_REMOTE=true`, the API puts validated assets into immutable object storage before queuing their content address. The worker confirms the object exists, records completion, and supports idempotent retries without a shared disk.

## Deploying changes

The initial deployments use CLI uploads of the current local checkout. Vercel deployment `dpl_FEjNWs63R9mqnpQ2EV49Ke6kcQXV` is the initial frontend release. The final API rollout is `fcfabdef-bdb5-49f1-9539-3b74d2c4c7fe` and the worker rollout is `45281a6f-58ed-436f-9cf7-cfe362e3e130`, both reported SUCCESS. No Git push or automatic Git deployment is configured. Continue on the requested branch. Never upload `.env.production`, `.env.local`, `.git`, local models, generated clients, or dependency directories. `.vercelignore`, `.railwayignore`, and `.dockerignore` exclude these. Production secrets are held in ignored, mode-600 `.env.production` locally and in the corresponding backend service environment. Use per-service explicit allowlists; never copy the whole environment file to a provider.

Use the production migration owner only for reviewed migrations, then run the RLS installer. Do not run the demo seed in production. Build the API from `docker/api.Dockerfile` and worker from `docker/worker.Dockerfile`. The Vercel project root is `apps/web`, Node 24, with workspace files available outside that root.

## Verified and remaining

- Hosted web-to-API health: Postgres and storage up.
- Private Supabase S3 temporary write, read and deletion passed.
- Fresh no-email learner signup, teacher session provisioning, password login, logout, and secure HTTP-only cookies passed.
- Real hosted Plan mode completed; real Act mode created a lesson artifact and completed its governed execution step.
- Real image generation reached approval, accepted the reviewed single-image manifest, completed on the configured self-hosted image model and saved a private artifact. The owner retrieved the generated PNG through the hosted API; an unauthenticated request was rejected with 401.
- Google OAuth passed real browser consent, callback, personal onboarding and signed-in teacher dashboard.
- Authentication regression tests and disk/durable asset ingestion tests passed.
- Self-hosted AI models endpoint returned HTTP 200; OpenRouter remains configured as fallback.
- Smart-contract publishing is disabled until a deployed Fuji contract, RPC and publisher key are configured. Private lesson creation is available.
- Sketchfab account OAuth callbacks were not migrated to the hosted domain in this deployment.
- Disposable QA workspaces are suspended after testing; their private artifacts and audit evidence are retained. The owner’s Google-created teacher workspace stays active.
- The self-hosted AI server and its configured HTTPS tunnel must remain online; hosting the app does not relocate that model server to Railway.
- Railway uses the existing trial account. Continued service depends on its trial credit/plan; no paid upgrade was purchased.
- Supabase free-plan storage and database limits apply. The application upload ceiling does not increase provider limits.
- HTTP deployment readiness checks are configured for API `/api/v1/health` and private worker `/health`, with traffic overlap and draining. Worker health binds to the private interface only when explicitly configured. No public worker domain exists.
- No continuous uptime monitor or external log drain is configured.
