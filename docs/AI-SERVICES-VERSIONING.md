# AI services and generated-content versioning

**Status:** implementation plan and initial registry  
**Applies to:** LessonCloud web, API, Leo/Mig workers, shared DTOs, and stored generated content

This is the source-of-truth for AI contract, prompt, model, and output-schema versions. The app queues AI work; it does not hold AI credentials or run inference. Versioning must follow the work across the web/API, the durable job, the worker, the result, and any saved content.

## Keep the version axes separate

| Version | Answers | Bump when |
| --- | --- | --- |
| Service contract | What operation and behavior the caller expects | Inputs, orchestration, validation, retry, or post-processing semantics change |
| Prompt set | Which system and task instructions produced the answer | Any prompt in that operation's prompt bundle changes |
| Output schema | How a result is represented and validated | Persisted shape or its interpretation changes incompatibly; use a migration for stored data |
| Provider/model | Which deployed model endpoint and immutable model revision ran | Model, quantization, serving template, or material runtime configuration changes |
| Editor/content format | How the saved result is viewed and edited | The product's authoring or playback format changes; this does not imply AI regeneration |

Use independent semantic versions (`MAJOR.MINOR.PATCH`). Major means an incompatible contract or meaning change; minor means a behaviorally meaningful compatible addition; patch means a correction with no intended contract change. Prompt changes always get their own prompt-set version even when the service contract remains stable. Never use one sitewide version number as a substitute for these dimensions.

## Current registry

The `LESSON_CONTENT_GENERATION_VERSION` constant in `packages/types/src/dto/ai-generation.ts` is the code-level registry for the lesson writer. Update the constant and this table together.

| Service ID | Current contract | Prompt set | Output schema | Code and status |
| --- | --- | --- | --- | --- |
| `lesson.content` | `1.5.0` | `1.5.0` | `LessonPlan` output `3` | Lesson orchestration and prompt passes in `apps/web/server/api/modules/learning-agent/lesson-writer.ts`; queued worker supplies model output. Persisted plans carry `generationProvenance`. Full legacy presentation updates run through the app's tracked lesson writer and return a proposal for teacher review. |
| Asset metadata enrichment | Existing `promptVersion` field | Per suggestion | Asset suggestion DTO | `apps/web/server/api/modules/assets/service.ts` and `packages/types/src/dto/asset.ts`; keep the established field and record its prompt revision when changed. |
| `lesson.focus` | `1.1.0` | `1.1.0` | Focus 2 | `LESSON_FOCUS_VERSION` covers topic suggestions, template, Bloom levels and validated 3DPlayground category pairs. |
| `lesson.outline` | `1.1.0` | `1.2.0` | Outline 2 | `LESSON_OUTLINE_VERSION` covers goal-aware instructions and editable section levels. |
| Prompt interpretation | Unversioned | Unversioned | Intent | Existing intent parsing and rules are unchanged. |
| Image generation and 3D processing | Worker-owned; not reliably recorded in this repo | Worker-owned | Asset/media schemas | Queued to Leo/Mig. Version worker prompts, model revisions, preprocessing and postprocessing in the worker registry, then return provenance with outputs. |
| Speech recognition, synthesis, and tutor responses | No complete LessonCloud content registry entry | Service-owned | Session/transcript/audio contracts | Add entries when integrated into LessonCloud; record STT, LLM and TTS versions independently. |
| `worker.media` (image + speech job types) | `1.0.0` | None (caller supplies the prompt or text) | `{ mime, base64, bytes, size \| voice }` | `cpanel/gateway/worker/worker.php` job types `image` (`/v1/images/generations`, PNG, sizes 256–2048) and `speech` (`/v1/audio/speech`, WAV, optional voice). Files return inline, capped at 3 MB base64 to fit jobs.php's 4 MB limit. No app feature queues them yet; the model revision is the AI service's and is not yet returned. Existing `chat` jobs are unchanged. |
| `worker.chat` usage (chat job result) | `1.1.0` | Unchanged | `{ text, usage?: { input, output } }` | `cpanel/gateway/worker/worker.php` `runChat` now also returns the AI service's token counts when it reports them. The app (`apps/web/server/api/lib/ai.ts`) charges credits from them, and estimates from the text when they are absent, so older workers keep working. Prompts, routing and answers are unchanged. |
| `scene.author` | `1.2.0` | `1.3.0` | Scene changes over sim format `1` | `apps/web/server/api/modules/learning-agent/scene-author.ts` (route `POST /learning/scenes/author`) and `scene-author-prompt.ts` (`SCENE_AUTHOR_VERSION`). Builds or changes a Scene Builder scene: the AI answers with a list of changes (`packages/types/src/scene/ops.ts`), never code. The server applies them to a copy, checks the result (`reviewSceneAnswer`, `checkSim`) and asks once for a fix. Each AI edit stamps `project.sim.provenance`. The simulation format (`SIM_FORMAT_VERSION`, `packages/types/src/scene/schema.ts`) is an editor/content format, versioned separately. |
| `thumbnail.cover` | `1.1.0` | `1.1.0` | One 1024×576 WebP picture, no text | `apps/web/server/api/lib/thumbnails.ts` (`THUMBNAIL_PROMPT_VERSION`), routes `GET /thumbnails/:type/:id` and `POST /thumbnails/:type/:id/regenerate`. Cover pictures for lessons and simulations, drawn by the AI worker's image job (`qwen-image-2.1-turbo`) from the title, audience, subject and summary (lessons) or the objects and first caption (simulations). Compressed with `sharp` to WebP, highest quality under 1 MB (typically 20–60 KB), stored in `content_thumbnails` with provenance (`service`, `promptVersion`, `quality`, `createdAt`). Made once when a lesson or simulation is first saved, charged `THUMBNAIL_CREDITS` after it is saved. |

`presentationEditorVersion` is an editor-format marker. It is intentionally independent from `generationProvenance`; changing the slide editor does not claim that the model generated the content again.

### Chat usage and credit metering

Contract 1.1.0 (2026-12-26) adds an optional `usage` object to `chat` job results. It is additive: the app reads it when present and otherwise estimates tokens at four characters each, so queued jobs and older workers are unaffected. Credit prices live in `apps/web/lib/credit-rates.ts`; no prompt, model routing, output or content schema changes.

### Worker media jobs

Contract 1.0.0 (2026-12-26) adds the `image` and `speech` job types to the AI worker on the `ai_enrichment` queue. These are new payload types, so existing queued `chat` jobs and stored content are unaffected. Replace every running worker before anything queues them: an older worker fails unknown types without retrying. No content schema or editor version changes.

### Lesson design metadata

Service 1.4.0 and prompt set 1.3.0 carry topic, validated classification, selected template and objective levels through lesson creation. Practice tasks reference the objective they cover. The lesson writer saves the focus and outline version stamps for AI suggestions, plus its own generation provenance. Rules fallbacks do not claim AI focus or outline provenance. Output revision 3 adds optional fields to LessonPlan. The lesson format remains 1 and the editor remains 2. Existing queued jobs and published definitions require no migration. Deploy updated strict readers before writers. No worker or model changes.

### Teaching layouts and section purpose

Service 1.3.0 and prompt set 1.2.0 prioritize each confirmed section’s teaching purpose, age band, evidence and available visual cues. New scaffolds use independent responses and avoid unsupported model actions. Rewording keeps keyed checks intact. New generated headings and cues have shorter limits, with a validated scaffold fallback. Enrichment is limited to one supporting card and skips busy activities. The thirteen editor recipes compose existing blocks and scenes. An optional teachingStage on outline sections preserves the selected flow through reordering. Guided stages use a focused prompt and a reasoning task. Final checks remain activities. Older queued inputs without the field retain the role-based path. LessonPlan output schema 2 and editor version 2 are unchanged. Previously saved decks are read without regeneration.

### Freeform 3D

Service 1.2.0 uses prompt set 1.1.0 for variable-length sections. Schema 2 adds the freeform template ID. Existing decks keep their saved template. Deploy readers before writers.

[Mayer (2017)](https://doi.org/10.1111/jcal.12197) informs the plain background, nearby cues and short segments. [Chi and Wylie (2014)](https://doi.org/10.1080/00461520.2014.965823) informs prompts to construct explanations and compare alternatives. The two-to-six slide range is an editor constraint.

## Teacher-facing AI identity

The lesson composer displays **Leo V1** as the teacher-facing product family. Its major number is derived from the major version of `LESSON_CONTENT_GENERATION_VERSION.serviceVersion`, so compatible `1.x` contract updates keep the visible label stable. The tooltip exposes the full service contract version. This label is not a model revision, prompt-set version, output-schema version, or editor version; keep those values in generation provenance and job telemetry.

## Persisted provenance

`LessonPlan.generationProvenance` records the service ID, service version, prompt-set version, output schema version, generation timestamp, and optional provider/model revision. It describes the generated snapshot. Manual teacher edits do not erase or silently rewrite that provenance. A later full regeneration replaces it with the new generation's versions; section-level regeneration will need per-section provenance before it is represented as a distinct generation event.

Never store API keys, worker tokens, signed URLs, or private prompt context in provenance. Do not label a model as known if the worker did not report an immutable model revision. Existing content without provenance is legacy content and remains readable; do not backfill a guess.

For each new or revised durable AI job, the target envelope is:

```json
{
  "aiContract": {
    "serviceId": "lesson.content",
    "serviceVersion": "1.0.0",
    "promptSetVersion": "1.0.0",
    "outputSchemaVersion": 1
  }
}
```

The worker must echo the resolved provider/model revision and the exact contract versions in its result. Retry the version pinned on the original job, not the latest registry entry. Keep the job payload compatible with deployed workers during rolling releases.

## Current change recorded

### Cover pictures: `thumbnail.cover` 1.1.0 (2026-12-28)

Lesson covers drew schoolchildren instead of the topic: lesson summaries are written for teachers ("introduces Class 6 students to…"), and the image model followed those words, while "do not draw children" made it worse. Lessons now take two steps: the text model first writes one concrete picture description (objects, materials, living things, places, processes; no people unless the topic is about people, history or the body; no classes, lessons or text), then the image model draws that. The description is stored in the cover's provenance (`brief`). Simulation prompts describe a tabletop model made of its objects, unlabelled, with no mention of people. Still one cover price. `backfill-thumbnails.mts --redraw` redraws covers from an older prompt version.

### Cover pictures: `thumbnail.cover` 1.0.0 (2026-12-28)

New service. Lessons and simulations get an AI cover picture the first time they are saved (Leo's lesson writer, the lesson-plan create routes, and saving a scene with a simulation). The prompt asks for a clean, bright educational illustration of the main idea, 16:9, with no text, because the image model draws labels poorly. The owner can draw a new one (`POST /thumbnails/:type/:id/regenerate`). Existing items are filled once, free, by `apps/web/scripts/backfill-thumbnails.mts`. Lesson content and its provenance are unchanged; the picture is stored apart from the lesson definition.

The 3D-first editable presentation prompt and slide enrichment guidance are included in `lesson.content` prompt set `1.0.0`, the bootstrap baseline for this registry. The update path now executes the tracked writer in the app and returns a reviewable proposal, so the service contract is `1.1.0`; this does not change prompt set `1.0.0`. Future prompt edits must bump `promptSetVersion`. Presentation editor changes remain tracked separately by `presentationEditorVersion`.

### College and university: `lesson.content` prompt set 1.5.0, `lesson.outline` prompt set 1.2.0, model labels and model plan (2026-12-27)

Lessons can be for college and university students, not only school classes.

- **Prompts:** the lesson writer, outline planner, fact-checker, 3D label writer (`studio-ai.ts`) and model planner (`model-plan.ts`) now say "school, college and university" instead of "school". The writer pitches depth and vocabulary to the audience instead of "age-appropriate", and for higher education asks for discipline terms, real cases or data, and reasoning, application and critique. The fact-checker compares with "a standard textbook at that level". The label writer's default audience is "students".
- **Flow band:** `flowSchema.band` (`packages/types/src/dto/presentation-flow.ts`) gains `higher` beside `6–8` and `9–12`. `flowBandFor` returns it for college and university audiences (1st year, semester, UG/PG, degrees, diploma). Section and flow scaffolds use "discipline terms, a real case or data, and ask where the model or theory breaks down" for it.
- **Prompt interpretation:** `parseLessonPrompt` also reads semesters, degree names (B.Sc, M.Tech, MBBS, MBA, PhD…), college and university. `CLASS_CHOICES` adds Final year UG and Postgraduate.
- **Compatibility:** additive. Stored flows with `6–8` or `9–12` still validate; queued jobs are unaffected. Model labels and the model plan have no version constant yet; this entry records the change.

### `lesson.content` 1.5.0 / prompt set 1.4.0 (2026-12-26)

Slides teach on screen, not only in the teacher note.

- **Prompts (1.4.0):** slide rewording and freeform slides ask for a topic-specific heading on every slide and a key idea in `text` of up to 25 words; the teacher note (`say`) adds to the screen and never holds the only fact. Previously `text` was limited to 10 words and explanations went to the note. `text` accepts up to 220 characters in the answer schema (the stored slide limit stays 400).
- **Contract (1.5.0):** every lesson-writer AI call is retried once when it fails or returns the wrong shape. Slide rewording that keeps the skeleton headings is asked once more; remaining skeleton headings are replaced by a fact from the slide's teacher note, or the section title. Decks Leo didn't reword show the fact from each slide's teacher note instead of a generic prompt (`factFromNote`, `withNoteFacts` in `packages/types/src/dto/slide-layouts.ts`). Sections without a model, picture or activity scene use the `spotlight` layout instead of an empty `stage`.
- **Compatibility:** no stored shape changes. Existing lessons keep their slides until a section is regenerated or revised; queued jobs are unaffected.

### `scene.author` prompt set 1.3.0 (2026-12-26)

AI-built simulations use plain, distinct colours.

- **Prompt (1.3.0):** a new rule gives a basic palette (red, blue, green, yellow, orange, purple, black, white), asks for different colours on neighbouring objects, and makes bases, boards and tables light grey instead of dark or wood brown. The worked circuit example's board is now light grey (`matte`, `#e5e7eb`) instead of brown wood.
- **Contract:** unchanged (1.2.0).
- **Editor format:** simulation entities gain an optional `hidden` flag, set from the editor's object list (sim format stays `1`; the field is additive and the AI is not asked to use it).
- **Compatibility:** existing scenes keep their colours; no stored shape changes.

### `scene.author` 1.2.0 / prompt set 1.2.0 (2026-12-26)

An answer that builds nothing visible is no longer reported as a success.

- **Prompt (1.2.0):** `ops` must be one flat list, never nested inside another change, and a build must add the objects, paths, behaviours and controls it needs.
- **Contract (1.2.0):** `reviewSceneAnswer` lifts changes nested in another change's `ops` back to the top level. When the scene was empty and still has nothing visible after the changes, it reports `NOTHING_VISIBLE`, which triggers the repair pass. If the repaired answer still builds nothing, the route answers `409 AI_BAD_ANSWER` instead of applying only the auto-added name.
- **Compatibility:** no stored shape changes; answers that were valid before stay valid.

### `scene.author` 1.1.0 / prompt set 1.1.0 (2026-12-26)

AI-built scenes always get a name.

- **Prompt (1.1.0):** the answer is now `{ title, summary, ops }`. `title` is a 2–6 word scene name in the request's language, and the AI is told to set it with `setScene` for new scenes and to keep a name the teacher already gave. The worked example carries a title.
- **Contract (1.1.0):** `reviewSceneAnswer` takes the request. When the scene is still unnamed after the changes ("Untitled experience", empty), `nameScene` appends `setScene { title }` with the AI's title, or a name taken from the request (`titleFromRequest`). Answers without `title` are still accepted.
- **Compatibility:** no stored shape changes.

### `scene.author` 1.0.0 / prompt set 1.0.0 / sim format 1 (2026-12-26)

New service: AI builds and changes 3D scenes and simulations in the Scene Builder.

- **Inputs:** the teacher's request; the scene (parts, shots, current simulation layer); an outline the browser reads from the live scene (each object's world box and up to 80 named model pieces with their boxes, plus every piece name for checking); the teacher's 60 newest library models (id, title). The language is taken from the request (`detectLessonLanguage`), or the AI is told to match the request's language.
- **Output:** `{ summary, ops }`. The changes add, update or remove entities (shapes, tubes, lathe, extrude, arrows, labels, liquids, groups, ready-made components), paths, state and formulas, behaviours (flow, emitter, spin, oscillate, orbit, followPath, bind, glow, pulse, colorBy, opacity, show, explode, keyframes), controls, click interactions, hotspots, readouts, captions and model edits. They can also change existing scene objects, add library models, change scene settings and add camera views. Formulas run in a safe evaluator (`packages/types/src/scene/expr.ts`), never as code.
- **Checks (contract 1.0.0):** each change is validated alone, so a bad one is dropped and the rest kept. The applied result is checked for unknown targets, model pieces and paths, formulas that don't parse or use unknown names, self-referencing formulas, unknown components or settings, controls without state, library models not in the list, and more than 4,000 particles. If anything is wrong, one repair call is made with the exact problems, and the answer with fewer problems wins. Problems that remain return as `warnings`, and the browser renders defensively (missing targets are skipped, broken formulas fall back to defaults).
- **Model and cost:** one or two `chat` calls on the `ai_enrichment` queue, `maxTokens` 8000, 150 s timeout, `feature: 'scene_author'`, charged per token to the teacher.
- **Persistence:** applied changes are one undo step in the editor. `project.sim` is saved with the scene (validated by `simLayer` on save) and carried into exported GLB extras and the player (`tour.sim`). No database migration: it lives in the scene's JSON.
- **Compatibility:** scenes without `sim` are unchanged. Model pieces keep their original names in `userData.sourceName` when the player renames nodes, so piece targets work in playback.

## Change workflow

For a change affecting an AI operation:

1. Identify its service ID and owning code/worker before editing.
2. Update the prompt-set, contract, schema, and model versions affected by the change. Keep unchanged axes unchanged.
3. Stamp the queued request with the selected versions so a queued or retried task is reproducible across deploys.
4. Validate the response against the declared output schema. Store the version bundle with the saved artifact and retain source references separately.
5. Add or update fixtures for valid output, malformed output, old stored content, and the relevant grade/language/model edge cases.
6. Record migration and rollback behavior. Never rewrite prior teacher content on deploy; use a visible, reviewable regeneration or an explicit migration.
7. Update this registry and the relevant architecture/API documentation in the same code change. Record the change in `Current change recorded` or the service's release history.

## Rollout plan

1. **In-repo provenance (started):** version the lesson writer and save provenance in lesson plans. Retain backward compatibility for records without it.
2. **Durable job pinning:** add the version bundle to lesson-generation, image, annotation, translation, and other AI job envelopes. Make Leo/Mig return it with results. Add a worker compatibility window and a retry test.
3. **Model identity:** require an immutable provider/model revision from each worker integration; distinguish model weights from serving/runtime configuration.
4. **Per-artifact provenance:** record versions on sections, slides, images, translations, and other independently regenerated outputs where partial jobs can mix generations.
5. **Operations and evaluation:** log service/version, latency, retry/invalid-output counts, source IDs, and usage against each job. Keep content payloads and sensitive teacher data out of general logs. Compare new prompts/models on reviewed fixtures before rollout; use a kill switch and explicit rollback.

## Boundaries and open implementation work

- The app-side queue and prompt/schema logic are visible in this repo. Leo/Mig source and their model-serving manifests are not part of this checkout, so worker-side version pinning and exact model revisions remain an integration task.
- `apps/web/server/api/lib/ai.ts` currently enqueues generic chat jobs without an operation/version envelope. Add that only with corresponding worker support; do not send unknown fields to a strict production worker.
- Model search, ranking, local fallback rules, and deterministic slide scaffolding are not AI services. Version their algorithms only when a persisted result needs reproducibility; do not mislabel them as model generations.
- A generated-content version and an editor-format version answer different questions. A UI release must not masquerade as a new AI generation.
