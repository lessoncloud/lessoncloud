# Annotation Studio

The supplied **Teach with 3D Studio** is integrated as the actual studio engine, rather than approximating its editor with the retired label forms. Attribution to Prof. Abhi Mitra / Future Nexus Labs / Centurion University remains in the studio and source notice.

## Where to use it

- **Workspace → Annotation Studio** lists private library models and opens a new import session.
- **Library → model → Open Annotation Studio** edits that model’s saved studio.
- **Lesson playground → Annotations** chooses a section and edits its own studio snapshot. Save draft persists it with the lesson. Study and Present run the supplied interactive player.
- AI-created exploration sections copy the selected private model’s saved studio, when available. AI revisions preserve an existing section studio, including full-contract responses. Text-model prompts receive at most 20 label/explanation summaries and omit geometry, quizzes and thumbnails. The agent points authors to the studio rather than inventing mesh coordinates.

The studio includes surface placement, dragging/repositioning, ordered labels, duplication/deletion, undo/redo, explanations, mesh attachment, Pulse/Isolate/X-ray/Explode, animation triggers and playback controls, opening view, lighting, contextual guide, identify/locate practice quizzes, results/retry, and portable `.3dexperience` ZIP import/export. Practice model builders and model conversion from GLB, glTF with sidecars, ZIP, OBJ/MTL, FBX, STL and PLY remain available. Imports become self-contained GLB before entering DAM’s existing model validator.

## Persistence and lesson boundaries

Model bytes use the existing private storage service. `GET/PUT /learning/library/:id/studio` stores a validated document under model metadata with its own `studioRevision`. Writes lock the owned model and compare the expected revision; another tab’s edits cannot be silently overwritten. Existing model metadata and legacy labels are preserved. Heavy studio documents are excluded from library listing responses. The owned thumbnail endpoint can serve the studio’s captured JPEG preview.

Each section can contain `annotationStudio`, validated by the shared schema. It stays attached to the existing private/asset visual or model activity. Changing a section visual clears the old studio. Existing lesson ownership, review, publication, release-model access, grading and licensing checks remain in force. Study/publication snapshots copy the document; later library or draft edits do not alter a release.

The studio’s quizzes are **self-assessment practice**. They do not award platform assessment credit. Existing lesson quizzes continue through the server’s grading path, whose answer keys are removed from learner payloads. The studio’s explanations and target identities are learning content, not hidden exam keys. Narration remains unavailable where the supplied reference has no audio; no translation/TTS functionality is claimed.

## Isolation and limits

The engine runs only inside an opaque-origin iframe (`allow-scripts allow-downloads`, no `allow-same-origin`). It has no auth credentials, API access, parent DOM access, or persistent browser storage. Its IndexedDB/localStorage calls use session-only adapters; the parent owns network persistence. Message reception checks the exact iframe window, validates documents, and ignores edit messages in playback mode. Child CSP blocks network requests; model resources arrive as authorized blobs. Missing/remote texture sidecars fail explicitly.

Models: 50 MB input, existing 2M-triangle / 500-mesh validator and private-library quota. Model ZIP expansion: 100 MB, 50 MB per entry, 1024 entries, traversal rejected. Lesson packages retain the supplied manifest/hash/path validation. Documents: at most 100 annotations, 100 practice questions, 400 translations and 2 MB; whole lesson JSON is bounded at 8 MB. Failed saves remain visible with retry and export-backup guidance. Revision conflicts require reopening/reconciling, never force-overwrite.

## Maintaining the supplied engine

`apps/web/public/annotation-studio/SOURCE.json` records hashes of the supplied compiled files. Run `python3 scripts/vendor-annotation-studio.py /path/to/Teach-with-3D-Studio` to reproduce the engine adaptations; exact patch anchors fail closed if the upstream bundle changes. `bridge.js`, `workspace.css`, and `index.html` are DAM-owned adapter files. The compiled vendor assets are excluded from formatter rewrites and loaded only when a studio frame opens.

The reference is a packaged offline artifact, not its original unbundled sources. REA analysis plus focused readable-source inspection covered the application/editor/player/import/export behavior; third-party renderer internals were not audited line by line. Keep the original supplier attribution and obtain an updated source distribution for future deep renderer changes.

## Verification on 8 December 2026

BrowserOS Neo: practice engine creation, geometry rendering, two surface labels, text explanation, Pulse, quiz creation, correct answer/results, reopen after save, portable download and reimport (IDs remapped), attach to a separate example lesson, Save draft, Study and Present. Automated checks cover document validation, opaque sandbox, model ownership, revision conflict, metadata preservation, immutable study snapshots, AI composition attachment/preservation and existing web/worker behavior. Production build and package typechecks pass.

Not claimed: all-format/device/browser coverage, mobile authoring parity, screen-reader/WCAG certification, performance profiling, or a new production deployment. The full desktop workbench scrolls on narrow screens. Public-preview studio access uses the existing published lesson/model authorization boundary; no public lesson was published during QA.
