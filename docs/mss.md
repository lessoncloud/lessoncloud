# Model Storage Server

New private library GLBs and Sketchfab previews use MSS when configured. Existing
local and S3 files stay where they are. The app never gives a browser the signing
secret, a Cloudflare Access service token or access to arbitrary MSS routes.

## Deployment

Use the root `.env.local` locally. In Vercel, configure Preview and Production separately.
Mark secrets Sensitive and redeploy after changes. Never use a NEXT_PUBLIC variable for
credentials. Use isolated service credentials and storage for test and production.

| Variable | Purpose |
| --- | --- |
| MODEL_STORAGE_URL | Existing LessonCloud MSS HTTPS origin. Local HTTP is limited to loopback on a separate port from LessonCloud. |
| MODEL_STORAGE_HMAC_SECRET | Matching MSS signing secret |
| MSS_BASE_URL and MSS_HMAC_SECRET | Alternative pair. If either is provided both are required, taking precedence over MODEL_STORAGE variables. |
| MSS_ENABLED | Set true on deployments requiring MSS to fail startup on missing config. With no flag, adding a credential pair activates the integration. False disables it, including access to MSS files. |
| MSS_CF_ACCESS_CLIENT_ID and MSS_CF_ACCESS_CLIENT_SECRET | Optional pair for Cloudflare Access on signed API calls |
| MSS_FILE_ORIGINS | Comma-separated extra browser PUT and download origins, including any custom CDN or object store. The MSS origin is included automatically. |

Enable automatic network time on both hosts. Timestamps have a five-minute window.
Keep /readyz reachable anonymously. Run `npm run mss:check` on each deployment.
Expect successful GET /readyz and HTTP 200 for signed GET /v1/models?limit=1.
Run `npm run mss:test` offline. Check that request tracing and proxy logs omit query
strings for file capabilities. The browser's connect-src and img-src rules are in
`apps/web/next.config.ts`. Configure exact LessonCloud origins at MSS and the backing
bucket, including the local development origin if needed. Allow GET, HEAD, PUT,
Range and required upload headers, expose ETag and Content-Range, and test preflight
with a real signed URL. Only the control API gets Access headers.

## Storage and recovery

Each private learning_sources UUID is a scene. Its owner is the authenticated user UUID.
The tenant gateway scopes the row. A model referenced by multiple lessons retains the
same scene. Releases check visibility before resolving the owner's source. The gateway
does not hold transactions across HTTP calls. Pending uploads reserve capacity and
conditional status updates serialize finalization, replacement and removal. Limit each
library to 20 models and 200 MiB, each GLB to 200 MiB and each thumbnail to 5 MiB.
Unfinished browser reservations expire after 24 hours. Signed parts can be renewed.
A ready row has storage_path = 'mss:glb' and metadata.mss containing modelId,
attachmentId and kind. Optional thumbnailLink and usdzLink are independent. Apply
the lesson_model_storage view in cpanel/database/upgrades.sql to existing databases
for SQL reporting. It needs CREATE VIEW permission. Fresh installs get it from
schema.sql. No new Prisma table or copy of existing files is required.

For a stuck verifying, replacing or detaching row, reconcile the scene's active links
against the saved metadata before retrying writes. A timed-out attach may have succeeded.
Never replay attachment POSTs without checking. Removal detaches without deleting bytes.
Previously signed capabilities can work until expiry. Before any owner-wide detach,
stop imports and reconcile all pending work. Owner detach is a trusted client method
only, never a browser endpoint.

The private studio remains separate. Choosing Edit shared hotspots loads the model's
versioned annotations. Only shared hotspot edits go to MSS. Reload and reapply on a
409 version conflict. The worker PATCH helper merges translation updates without
a base version. Keep private quizzes and teacher notes in LessonCloud. Do not send
application gateway credentials to workers.

## Existing-file migration proposal, pending approval

1. Inventory the legacy storage locations. Build a protected manifest with ownerId,
   sceneId, kind, sourceUrl and sketchfabUid. Generate any temporary source capabilities
   only for the importer. Never put them in the app database, logs or repository.
2. Use the MSS README importer on a staging sample. Join JSONL results by one-based
   input line, never output order. Keep row order and paths stable when resuming.
   Refresh only expired query strings.
3. Verify sizes, digests, active links, access controls, previews and usage. Switch
   each verified record to MSS IDs while keeping the old storage location in a
   protected rollback inventory.
4. On failure detach new links by ID, restore prior links with their newly returned
   attachment IDs, revert affected app rows and retry rolled-back rows with a fresh
   output file. Keep all original files intact.

## Implementation file map

| File under apps/web unless otherwise specified | Responsibility |
| --- | --- |
| server/api/lib/mss.ts | Server configuration, signatures, typed operations and errors |
| server/api/lib/mss-transfer.ts | Multipart transfer, verification, lookup and compensation |
| server/api/env.ts | Parse the MSS settings with the API environment |
| instrumentation.ts | Check required credentials at Node startup |
| next.config.ts | Load root settings and allow model origins in browser policies |
| server/api/modules/learning-agent/model-inspection.ts | Shared GLB validation and library limits |
| server/api/modules/learning-agent/model-storage.ts | Scene ownership, direct-upload lifecycle, imports, duplication, replacement, removal and usage |
| server/api/modules/learning-agent/library.ts | Select storage backend and serve authorized files and previews |
| server/api/modules/learning-agent/model-picker.ts | Stable app URLs for MSS previews |
| server/api/modules/learning-agent/folders.ts | Hide unfinished and detached models |
| server/api/modules/learning-agent/model-annotations.ts | Map studio hotspots to versioned MSS annotation sets |
| server/api/modules/learning-agent/annotation-studio.ts | Authorize shared saves and protect private revisions |
| server/api/modules/learning-hub/routes.ts | Resolve owned source downloads |
| server/api/modules/lesson-plans/routes.ts | Resolve authorized lesson visuals |
| server/api/modules/lesson-plans/public.ts | Resolve published visuals following visibility checks |
| server/api/modules/tools/sketchfab.ts | Rank public library matches and check cache before conversion |
| lib/api.ts | Send browser Blob parts directly and refresh expired descriptors |
| components/learning-library.tsx | Usage, duplication and removal actions |
| components/annotation-studio-native.tsx | Keep browser credentials on the app origin |
| components/annotation-studio-workspace.tsx | Separate private and shared editing modes |
| server/api/modules/learning-agent/model-storage.test.ts | Test route authorization, storage and redaction with isolated fixtures |
| Root .env.example | Blank deployment variables |
| Root package.json | Register connectivity and test commands |
| Root scripts/check-mss.mts | Read-only readiness and signed-list checks |
| Root scripts/mss.test.mts | Client and transfer contract tests |
| Root scripts/check-db-gateway.mts | Count only physical application tables |
| Root cpanel/database/schema.sql | Include the reporting view for new databases |
| Root cpanel/database/upgrades.sql | Add the reporting view to existing installations |
| Root docs/architecture.md | Update the MSS implementation status |
| Root docs/mss.md | Configuration, recovery, migration proposal and implementation map |
