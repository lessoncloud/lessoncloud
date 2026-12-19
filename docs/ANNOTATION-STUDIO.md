# Annotation Studio

Annotation Studio is a platform-owned React and Three.js workspace. It uses the LessonCloud theme and shares one editor between model-library annotation and lesson authoring. Study and Present use the same learner experience. The supplied Teach-with-3D-Studio application was audited as a workflow reference; its bundled HTML/CSS/JavaScript editor is not shipped or embedded.

## Authoring tools

- **Labels:** import supported 3D models, add ordered points, attach each point to a moving model part or place it freely, edit label and translated heading/body, select marker colors, reorder by drag or arrow, duplicate, move and delete points, and choose pulse, isolate, X-ray or explode effects. Annotation-triggered model clips and looping are supported.
- **Guide:** a guided checklist with progress, collapse/expand, one-step or all-step views, optional-step skips, “Show me” navigation to the relevant tool, and completion state. It covers model navigation, opening view, points and explanations, effects, animation, lighting, quiz, lesson credit/details, learner preview and portable export.
- **Quiz:** create a quiz, choose identify or locate for each point, reorder/remove questions, shuffle distractors, and preview the activity. Learners receive per-answer feedback, a score summary, retake control and model-surface selection for locate questions. Identify questions need multiple labelled points to provide meaningful choices.
- **Camera:** set and save the opening angle, reset the camera and capture a lesson thumbnail.
- **Lighting:** change the key light position, key intensity and ambient fill with a live preview; explicitly save the setup.
- **Animation:** inspect clips, rename them, choose the opening clip, preview/play/pause, seek, step in 0.1-second increments, jump to the end, loop and set 0.25×/0.5×/1×/2× playback speed.
- **Details:** edit lesson title, author, subject, topic, learning summary and viewing style. Review or enter model title, creator, profile, license and source attribution. Sketchfab ZIP credits are parsed when supplied by the archive.

The editor also offers built-in procedural practice models, undo/redo, autosave to the authenticated private workspace, fullscreen authoring, a learner preview with guided point navigation, quick practice, animation controls, annotation visibility, auto-rotation, speech narration and portable `.3dexperience` import/export.

## Model formats

The editor imports GLB, glTF with external buffers/textures, OBJ with MTL files, STL, PLY, FBX, DAE, 3MF and Sketchfab ZIP downloads. Model bytes use the existing private storage service. `.3dexperience` exports package lesson data, model bytes, translations, credit and an optional thumbnail.

## Persistence and lesson boundaries

`GET/PUT /learning/library/:id/studio` stores a validated document under model metadata with its own `studioRevision`. Writes lock the owned model and compare the expected revision; another tab's edits cannot be silently overwritten. Existing model metadata and legacy labels are preserved. Heavy studio documents are excluded from library listing responses. The owned thumbnail endpoint can serve the captured JPEG preview.

Each lesson section can contain `annotationStudio`, validated by the shared schema. It stays attached to the existing private/asset visual or model activity. Changing a section visual clears the old studio. Existing lesson ownership, review, publication, release-model access, grading and licensing checks remain in force. Study/publication snapshots copy the document; later library or draft edits do not alter a release.

Studio quizzes are self-assessment practice and do not award platform assessment credit. Existing lesson quizzes continue through the server grading path, whose answer keys are removed from learner payloads. Studio annotations are instructional content, not hidden exam keys.

## Boundaries

The legacy standalone mode used browser-local storage, while LessonCloud persists through the authenticated workspace and supports portable offline export. The reference also includes device AR/hologram controls, but LessonCloud's annotation schema currently requires `ar_usdz_url` to be null and has no USDZ conversion pipeline; those controls cannot launch a real AR experience yet. Annotation translations can be entered in supported languages, but there is no translation-generation service wired into this editor. Model input is limited to 50 MB and remains subject to the existing validator and private-library quota.

## Verification

The editor matches the Teach-with-3D-Studio UI/UX layout (3-zone top bar, icon rail, dedicated tool drawer, full-bleed canvas with floating HUD and Guide overlay, Label Inspector, bottom status bar, and Lesson details modal) styled in LessonCloud's light warm-orange theme. `pnpm typecheck`, the focused annotation-studio tests and `pnpm build` pass. This is not a formal WCAG certification or exhaustive device/browser performance profile.
