# Annotation editor rebuild

Work branch: `codex/annotation-editor-rework` (requested 8 December 2026).

`eec2d60` checkpoints the preceding platform work: hosted authentication/storage integration, 3D-first learning workspaces, folders, streaming and learning-topic guardrails. The annotation reset follows that checkpoint as a separate commit. Unrelated report/output deletions in the workspace are excluded.

## Removed from the active authoring experience

- The old library annotation editor and lesson annotation panel, their AI sidebar, pin placement/dragging forms, save/review/history controls and chat redirects.
- The legacy annotation-generation specialist and automatic `label_model` fallback after lesson creation.
- Generated pin proposals and automatic reuse of model-library labels in new lesson composition. New lessons retain their interactive 3D scene and observation activities.
- Annotation-specific full-screen route chrome. Old `/library/:id/annotate` bookmarks redirect to the model viewer.

The private model browser retains uploads, model previews, rotate/zoom, separate/assemble controls, downloads, attribution and lesson creation. Existing lesson playback keeps its saved annotations and grading contracts. Underlying 3D rendering used by existing lessons is retained; removing saved content or shared rendering was not part of this reset.

## Retired API/job boundaries

Owned legacy model-label PATCH requests and lesson annotation POST requests return `410 ANNOTATION_EDITOR_RETIRED`; authentication and ownership checks still apply. Reading owned annotation history remains available for preservation and future migration. Queued `plan_annotate` jobs terminate with a clear retirement message instead of invoking the removed generator. Stale agent plans containing `label_model` produce a plain response and execute no annotation action.

No database rows, original files, saved annotation history or published releases are deleted by this change. No schema migration is required. The replacement editor design is intentionally not invented in this reset.

## Verification

Coverage includes retired write endpoints, unchanged stored lesson/model data, owner isolation, stale agent plans, queued job retirement, read-only model rendering and old-bookmark redirects. Existing lesson generation, streaming, source/image tools, folder management and playback suites are retained. Type checks and the production web build verify removal of the previous UI/component imports.

Verified locally: 146 worker tests, 18 focused API integration tests and 65 web tests passed. Web, worker and API type checks passed, and an optimized web build succeeded in an isolated output directory. No browser walkthrough was performed in this removal pass. No hosted deployment was performed.

## Replacement delivered

The new reference-based Annotation Studio is documented in [ANNOTATION-STUDIO.md](ANNOTATION-STUDIO.md). Legacy label-generation endpoints remain retired; saved old labels were not deleted or automatically reinterpreted as the new studio format.
