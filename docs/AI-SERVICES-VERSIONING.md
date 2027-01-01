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

## Prompt registry and rollback

Every system prompt and task instruction is in `packages/db/src/ai-prompts.ts`, one entry per prompt with its own version. Code calls `prompt(key, values)` (`packages/db/src/ai-prompt-store.ts`) and never holds prompt text of its own. The only exceptions are two one-line roles (quiz check, picture planning) and the style sentences sent to the image model (`lib/thumbnails.ts`, `pictures.ts`).

- **To change a prompt in code:** edit the text, bump its `version`, run `npm run prompts:lock`, bump the service's prompt set below and add an entry under *Current change recorded*. `npm run prompts:test` fails when a text changed without a new version.
- **To change one without a deploy:** admin portal, **AI prompts**. A saved version is named after the one it came from (`1.4.0-edit.1`), needs a note, and is never changed or deleted. It is refused when it lost a value or an answer field the code reads.
- **To roll back:** open the prompt, pick an earlier version, **Use**. It takes effect within about a minute, or within five on a server that was idle. Without a choice the built-in text is used, also when the database can't be read.
- **What ran:** each `chat` job carries `prompts`, the exact versions used, such as `["lesson.outline@1.4.0", "lesson.outline.draft@1.4.0"]`. The admin portal's **How Leo works** shows them per call. `generationProvenance` in a lesson records the built-in prompt set only, so for an edited prompt look at the jobs of that build (`trace.run`).
- **Storage:** `ai_prompt_versions` and `ai_prompt_active` (migration 13). The live site adds its built-in texts to the history, so old wording stays readable after the code changes. The history starts with that migration; older texts are in git.

## Current registry

The `LESSON_CONTENT_GENERATION_VERSION` constant in `packages/types/src/dto/ai-generation.ts` is the code-level registry for the lesson writer. Update the constant and this table together.

| Service ID | Current contract | Prompt set | Output schema | Code and status |
| --- | --- | --- | --- | --- |
| `lesson.content` | `1.13.0` | `1.11.0` | `LessonPlan` output `5` | Lesson orchestration and prompt passes in `apps/web/server/api/modules/learning-agent/lesson-writer.ts`; queued worker supplies model output. Persisted plans carry `generationProvenance`. Full legacy presentation updates run through the app's tracked lesson writer and return a proposal for teacher review. |
| Asset metadata enrichment | Existing `promptVersion` field | Per suggestion | Asset suggestion DTO | `apps/web/server/api/modules/assets/service.ts` and `packages/types/src/dto/asset.ts`; keep the established field and record its prompt revision when changed. |
| `lesson.picture` | `1.0.1` | `1.0.1` | Picture visual with `form`, `labels`, `caption` | `LEARNING_PICTURE_VERSION`. `apps/web/server/api/modules/learning-agent/pictures.ts`: plan, draw, check, find and verify a section's learning picture, for the lesson writer and for the editor (`POST /learning/pictures`). Provenance is kept with the picture's row. |
| `lesson.focus` | `1.1.0` | `1.1.0` | Focus 2 | `LESSON_FOCUS_VERSION` covers topic suggestions, template, Bloom levels and validated 3DPlayground category pairs. |
| `lesson.outline` | `1.4.0` | `1.4.0` | Outline 2 | `LESSON_OUTLINE_VERSION` covers goal-aware instructions and editable section levels. |
| `lesson.chat` | `1.1.0` | `1.1.0` | Reading 1 (`{ kind, reply }`) | `LESSON_CHAT_VERSION`. `converse` in `apps/web/server/api/modules/learning-agent/lesson-wizard.ts` (route `POST /learning/lesson-wizard/turn`). Leo reads whether a message is a question, a change or a model search, and answers questions. Nothing it writes is saved in a lesson. |
| `home.intent` | `1.5.0` | `1.4.0` | Intent 3 with optional server-derived `audience`; request takes optional `history` and `sourceIds` | `HOME_INTENT_VERSION`. `apps/web/server/api/modules/learning-agent/home-intent.ts` (route `POST /learning/home/intent`). |
| Prompt interpretation (rules) | Unversioned | Unversioned | Intent | Deterministic parsing of class, length, language and format. |
| Image generation and 3D processing | Worker-owned; not reliably recorded in this repo | Worker-owned | Asset/media schemas | Queued to Leo/Mig. Version worker prompts, model revisions, preprocessing and postprocessing in the worker registry, then return provenance with outputs. |
| Speech recognition, synthesis, and tutor responses | No complete LessonCloud content registry entry | Service-owned | Session/transcript/audio contracts | Add entries when integrated into LessonCloud; record STT, LLM and TTS versions independently. |
| `worker.media` (image + speech job types) | `1.0.0` | None (caller supplies the prompt or text) | `{ mime, base64, bytes, size \| voice }` | `cpanel/gateway/worker/worker.php` job types `image` (`/v1/images/generations`, PNG, sizes 256–2048) and `speech` (`/v1/audio/speech`, WAV, optional voice). Files return inline, capped at 3 MB base64 to fit jobs.php's 4 MB limit. `voice.read` queues `speech`; pictures and covers queue `image`. The model revision is the AI service's and is not yet returned. Existing `chat` jobs are unchanged. |
| `worker.chat` (chat jobs: usage, textbooks) | `1.2.0` | Unchanged | `{ text, usage?: { input, output } }` | `cpanel/gateway/worker/worker.php` `runChat` now also returns the AI service's token counts when it reports them. The app (`apps/web/server/api/lib/ai.ts`) charges credits from them, and estimates from the text when they are absent, so older workers keep working. Prompts, routing and answers are unchanged. Since 1.2.0 a job may carry `library`, a textbook search passed on to the AI service, and the result then lists the `books` used. |
| `scene.author` | `1.4.0` | `1.4.0` | Scene changes over sim format `1` | `apps/web/server/api/modules/learning-agent/scene-author.ts` (route `POST /learning/scenes/author`) and `scene-author-prompt.ts` (`SCENE_AUTHOR_VERSION`). Builds or changes a Scene Builder scene: the AI answers with a list of changes (`packages/types/src/scene/ops.ts`), never code. The server applies them to a copy, checks the result (`reviewSceneAnswer`, `checkSim`) and asks once for a fix. Each AI edit stamps `project.sim.provenance`. The simulation format (`SIM_FORMAT_VERSION`, `packages/types/src/scene/schema.ts`) is an editor/content format, versioned separately. |
| `thumbnail.cover` | `1.1.0` | `1.1.0` | One 1024×576 WebP picture, no text | `apps/web/server/api/lib/thumbnails.ts` (`THUMBNAIL_PROMPT_VERSION`), routes `GET /thumbnails/:type/:id` and `POST /thumbnails/:type/:id/regenerate`. Cover pictures for lessons and simulations, drawn by the AI worker's image job (`qwen-image-2.1-turbo`) from the title, audience, subject and summary (lessons) or the objects and first caption (simulations). Compressed with `sharp` to WebP, highest quality under 1 MB (typically 20–60 KB), stored in `content_thumbnails` with provenance (`service`, `promptVersion`, `quality`, `createdAt`). Made once when a lesson or simulation is first saved, charged `THUMBNAIL_CREDITS` after it is saved. |
| `voice.read` | `1.0.0` | None (the text is read as it is) | `{ mime, audio }`, WAV | `apps/web/server/api/modules/voice/routes.ts` (`VOICE_VERSION`, route `POST /voice`), voices in `apps/web/lib/voice-text.ts`. Reads lesson text, labels, simulation notes and Leo's replies aloud with the worker's `speech` job. |
| `studio.labels` | `1.1.0` | `1.1.0` | Label ideas (`summary`, three `ideas`) and labels | `apps/web/server/api/modules/learning-agent/studio-suggest.ts` (`STUDIO_LABELS_VERSION`, route `POST /learning/studio/labels/suggest`) and `studio-ai.ts` (`POST /learning/studio/labels`). Leo looks at a small picture of the model, its name and part names, suggests what its labels could teach, then writes them. |
| `newsletter.weekly` | `1.0.0` | `1.0.1` | JSON: `subject`, `intro`, `lesson`, three `ideas` (`title`, `text`, `prompt`), `tip`, `picture` | `packages/db/src/newsletter.ts` (`startIssue`, `advanceIssues`), read by `readNewsletter` in `newsletter-email.ts`. Writes the weekly “Plan Your Week” draft from one public lesson. Not charged. The prompt version is stored in `newsletter_issues.prompts`. An administrator edits and approves every issue. |
| `newsletter.picture` | `1.0.0` | `1.0.0` | One 1024×576 picture, saved as a JPG | Same file (`redraw` draws it again). The banner of one issue, drawn by the worker's image job. The prompt version is in the job's `prompts`. |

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

### Weekly newsletter prompt 1.0.1 (2027-01-01)

Leo now writes for Monday morning readers. The response schema and queued jobs are unchanged.

### Weekly newsletter: `newsletter.weekly` 1.0.0 and `newsletter.picture` 1.0.0 (2027-01-01)

Two new services with their own job payloads (`chat` and `image`, as before), so the worker needs no change. Leo never writes the “New on LessonCloud” part: only an administrator does. A text that can't be read is asked for once more, then the issue is marked as failed.

### School grade from attached material (2026-12-31)

`home.intent` 1.5.0 returns an optional audience when the extracted passages agree on one explicit school grade or range. The teacher’s stated class takes priority. Missing or conflicting grades still prompt a question. This runs alongside excerpt selection, with no new model call, prompt change or stored schema change.

### Attached files in chat (2026-12-31)

`home.intent` 1.4.0 and `lesson.chat` 1.1.0 accept optional `sourceIds` (up to 20). The server checks ownership and supplies up to 8,000 characters of relevant excerpts as reference data. Initial requests with files use the existing metered intent call to identify the subject, even for explicit lesson requests. Follow-up questions use the existing planner call. Mentioning a PDF in a question leaves the lesson format unchanged. Unavailable text prompts a retry or removal. Output shapes, saved lessons and queued jobs stay compatible.

### Readable sources (2026-12-30)

- **What changed:** documents are read in the browser (`apps/web/lib/document-text.ts`) and links by the server at once (`apps/web/server/api/lib/web-page.ts`). Before this no worker read them, so attached files never reached the lesson writer.
- **Contracts:** unchanged. The passages have the same shape as before, so no service or prompt version moves.

### Textbook search keeps the teacher's topic: `lesson.content` 1.13.0 (2026-12-30)

- **Why:** the goals step suggests narrower topics and the first becomes the lesson's topic. A lesson asked for as "Methods of irrigation" searched the books only for "Drip Irrigation".
- **Input:** for a new lesson, the writing calls now search for the topic in the teacher's request together with that focus. A change to a finished lesson still searches by the lesson's topic. The outline already searched by the request.
- **Compatibility:** only the search words change. Prompts, output schemas and stored lessons are unchanged.

### Learning pictures and cited sources: `lesson.picture` 1.0.1, `lesson.content` 1.12.0 (2026-12-29)

- **Why:** pictures decorated a section instead of explaining it, and a lesson didn't say which textbook pages it was written from.
- **Plan (`pictures.plan` 2.0.0):** Leo picks the sections whose idea can be seen and one of three forms: `parts` (an object with named parts), `steps` (2 to 4 stages, side by side) or `compare` (2 or 3 cases). It writes the scene, the labels with a short note each, and the idea to take away. At most two for each lesson, or four when it has no 3D model.
- **Draw (`pictures.style` 1.0.1):** 1280x720, still without any writing. The page adds the names as text, so they are exact, in the lesson's language and editable.
- **Check (`pictures.check` 1.0.1):** Leo looks at the drawing. A wrong one is drawn once more with the problem described, and left out if it is still wrong.
- **Labels (`pictures.find`, `pictures.verify` 1.0.1):** one call points at the parts. A second call sees only letters on the picture and says what each is on. A label is kept only when both agree, because a check that was told the names agreed with wrong points. Unconfirmed parts get one more try. A `parts` picture with fewer than two confirmed labels is drawn once more, and left out when it has none.
- **When the check can't run:** the picture is kept with its caption, and with whatever labels were confirmed.
- **Output schema 5:** the picture visual gains optional `form`, `labels` (`name`, `note`, `x`, `y`) and `caption`; the lesson gains optional `references`. Textbook references come from the `books` each writing call reports, merged by book, and are kept when the lesson is changed. Model references (title, author, licence, link) are filled in by the server on every save.
- **Cost:** 400 credits for each kept picture, once even when it was drawn twice, plus the tokens of the planning and checking calls.
- **Compatibility:** older lessons and pictures are unchanged and no migration is needed. An app version from before this change can't read a lesson that has the new fields, so deploy before building lessons for the live site. Without the current `worker.php`, no books are reported and none are cited.

### Prompt registry (2026-12-29)

- **Moved, not changed:** all prompts went from inline code to the registry. Old and new code were run side by side on 93 cases (lessons, outlines, chat, goals, models, labels, simulations) and sent the same 899 messages, character for character. No prompt set version changes.
- **Job payload:** `chat` jobs may carry `prompts`. The worker ignores it. Cover descriptions are now recorded under the feature `cover_brief` instead of `chat`.
- **Textbook search:** the writing calls search by the lesson's topic instead of its title, because a catchy title finds other pages.
- **Harness map:** moved from the web app's `/harness` to the admin portal. The web page, its endpoint and its browser tracing are gone.

### Textbook passages: `lesson.content` 1.11.0, `lesson.outline` 1.4.0 and `worker.chat` 1.2.0 (2026-12-29)

- **Input:** lessons for Classes 1 to 12 send a `library` search (`apps/web/server/api/lib/textbooks.ts`): topic, class, subject, and the board, or the country when no board is known. The board comes from the request, then the lesson being changed, then the teaching profile (`teacher-board.ts`). The outline request may carry `curriculum`. The AI service finds up to five passages in its textbook library and gives them to the model. College and general lessons send none.
- **Calls:** the outline, and the summary, sections, quiz and teach-back calls, including their retry. The quiz check, slides and pictures don't use it. Attached material is still sent as before.
- **Fallback:** if the AI service refuses the search (HTTP 400 or 403), the worker asks again without it.
- **Result:** the worker returns `books`: the titles and pages used, `[]` when nothing fitted, or `"refused"`. The admin portal shows it. Since `lesson.content` 1.12.0 the lesson keeps and shows it as its sources.
- **Retrieval only:** the books' embeddings are made beforehand on the AI computer. At run time only the search words are embedded, and nothing is added to the library.
- **Cost:** charged on the tokens the AI service reports. The balance check before the call doesn't count the passages.
- **Compatibility:** additive. Our prompt sets, output schemas and stored lessons are unchanged. An older worker ignores `library`, so replace the running workers to turn textbooks on.

### Simulation progress: `scene.author` 1.4.0 (2026-12-29)

- **Why:** a build takes one to three minutes and showed only a timer.
- **Output:** with `Accept: application/x-ndjson` the route answers with one `SceneBuildEvent` per line (waiting, writing, progress, checking, fixing), then `{ status, result }`. Without it the answer is the same single JSON object as before.
- **How:** the job payload carries `progress: true`. The AI worker then streams the chat answer and posts the text so far through `jobs.php` (`progress.partial`), which keeps it in `jobs.result` until the job completes. `sceneProgress` (`packages/types/src/scene/progress.ts`) reads the finished lines.
- **Prompt:** unchanged.
- **Compatibility:** an older worker ignores `progress` and an older `jobs.php` ignores `partial`: the build works, but the middle steps are ticked off only when the answer is complete. If the AI service refuses to stream, the worker asks again without streaming.

### Slide labels: `lesson.content` 1.10.0 (2026-12-29)

- **Why:** the small label above a slide showed planning words such as "Hero visual" and "Your reasoning".
- **Prompt and output:** when Leo rewords a deck, each slide may carry a `label`: a two to four word topic label in the lesson language, at most 24 characters. It is saved as the slide's `step`. A missing or overlong label, or one that repeats the heading or section title, is ignored and the built-in label stays. The extras step still gets each slide's original purpose, so guess slides keep their no-spoilers rule.
- **Built-in labels:** new slides from the layouts say "First look", "The key idea", "Try a new case" and so on.
- **Compatibility:** output schema unchanged. Older lessons are not rewritten: `slideLabel()` (`packages/types/src/dto/slide-layouts.ts`) swaps saved planning words for learner wording on screen. Labels a teacher typed are shown as typed unless they are exactly one of those words.

### Model labels: `studio.labels` 1.1.0 (2026-12-29)

- **Label ideas (new call):** when the label dialog opens, the browser draws the model as a 448 px JPEG and Leo answers with one sentence on what it shows and three ideas: name the parts, how it works, in real life. Each has a topic, one to three audiences and a number of labels. The levels in the teaching profile are preferred. The first idea fills the form; everything stays editable. It is one `chat` job with an `image_url` part, at most 700 output tokens, charged by tokens under `studio_marker_ideas`. The answer is kept while the model is open, so reopening the dialog asks nothing. If it fails, the form works as before.
- **Label writer:** takes an optional `focus` (`parts`, `process`, `real_life`) and several audiences, separated by commas. `count` is optional: without it Leo chooses from 2 to 12 (it used to default to 6). The dialog shows no number until Leo suggests one, and the teacher can change it.
- **Compatibility:** additive. Labels are saved as before.

### Quickstart pictures (2026-12-29)

The 50 pictures on Home's Quickstarts were drawn once with the `thumbnail.cover` style text and hand-written descriptions (`apps/web/scripts/draw-quickstarts.mts`), then saved as files in `apps/web/public/quickstarts`. Nothing is drawn while the app runs.

### Cover pictures: `thumbnail.cover` 1.1.0 (2026-12-28)

Lesson covers drew schoolchildren instead of the topic: lesson summaries are written for teachers ("introduces Class 6 students to…"), and the image model followed those words, while "do not draw children" made it worse. Lessons now take two steps: the text model first writes one concrete picture description (objects, materials, living things, places, processes; no people unless the topic is about people, history or the body; no classes, lessons or text), then the image model draws that. The description is stored in the cover's provenance (`brief`). Simulation prompts describe a tabletop model made of its objects, unlabelled, with no mention of people. Still one cover price. `backfill-thumbnails.mts --redraw` redraws covers from an older prompt version.

### Cover pictures: `thumbnail.cover` 1.0.0 (2026-12-28)

New service. Lessons and simulations get an AI cover picture the first time they are saved (Leo's lesson writer, the lesson-plan create routes, and saving a scene with a simulation). The prompt asks for a clean, bright educational illustration of the main idea, 16:9, with no text, because the image model draws labels poorly. The owner can draw a new one (`POST /thumbnails/:type/:id/regenerate`). Existing items are filled once, free, by `apps/web/scripts/backfill-thumbnails.mts`. Lesson content and its provenance are unchanged; the picture is stored apart from the lesson definition.

### Pictures in lessons: `lesson.content` 1.8.0 (2026-12-28)

Sections without a 3D model can now show a picture drawn by the image model.

- **Planning:** while the slides are written, one extra text call picks at most two sections where a picture helps, and describes each in English with alternative text in the lesson's language. It may pick none.
- **Drawing:** `drawPicture` (`apps/web/server/api/modules/learning-agent/pictures.ts`) queues a worker `image` job (1024x576, about 20 seconds). The prompt forbids any writing in the picture, because image models misspell labels. It is skipped with less than 30 seconds left, and a failure never fails the lesson.
- **Output schema 4:** a section's `visual` may be `{ kind: 'picture', sourceId, title }`. The picture is a WebP of about 50 KB in its own `learning_sources` row (`application/x-lessoncloud-picture`), so there is no migration. Pages always label it "AI picture".
- **Cost:** 400 credits for each saved picture (`TASK_CREDITS.image_generate`), and nothing for a failed one.
- **Changes to a lesson:** pictures it already has are kept. A lesson without any gets them only when the teacher asks.
- **Compatibility:** older lessons are unchanged. An app version from before this change can't read a lesson that has a picture, so deploy before building lessons for the live site.
- **Speech:** not used. In a test the speech model took 36 seconds, including any wait in the queue, for 11 seconds of audio. Read aloud kept the browser's voice then; since 2026-12-29 it uses the AI voice (`voice.read`).

### Lessons without a 3D model: `lesson.outline` 1.3.0 / 1.4.0 and `lesson.content` 1.9.0 (2026-12-28)

- **Why:** when no 3D model fitted a topic, the planner stopped at "Pick at least one".
- **Input:** `models` may be empty. The outline then has an explore section with `modelReference: null`, about pictures and real examples. With models, every rule is as before.
- **Prompts:** both services are told there is no 3D model and not to mention one. Prompts for lessons with a model are unchanged. AI pictures fill sections as usual.
- **Faster builds (`lesson.content` 1.9.0):** slide-design instructions no longer go to the summary, quiz and teach-back calls. `readAnswer` (`lesson-answers.ts`) accepts an answer wrapped in a larger object, and quiz questions under another key, instead of asking again. Pictures are planned as soon as the section texts arrive.
- **No pointing at missing pictures:** section and slide prompts say never to refer to a photo or diagram as shown in a section without a 3D model.
- **Compatibility:** output schemas are unchanged. An older app version refuses an outline without models, so nothing is half-built.

### `scene.author` 1.3.0 / prompt set 1.4.0 (2026-12-28)

- **Why:** asked for one big JSON object in JSON mode, the model closed its answer after one or two settings and built nothing (three of three real requests).
- **Answer format:** one change per line, JSON mode off. `readSceneAnswer` (`packages/types/src/scene/read.ts`) also reads the old list form, keeps every change it can read and reports the lines it can't.
- **Repair:** the second call sends only corrections, merged onto the first answer by id (`mergeSceneOps`).
- **Formulas in sizes and positions:** the AI may write `"height": "L"`. `lowerFormulas` (`packages/types/src/scene/formula-fields.ts`) turns it into the value now plus a `bind` behaviour, so the stored format is unchanged.
- **Prompt:** a second worked example (`PENDULUM_EXAMPLE`) and a rule for things that swing or turn about a point.
- **Time:** the whole request stops at 280 s, one call at 230 s. A repair of a usable scene starts only with 60 s left.
- **Compatibility:** the API answer and the simulation format are unchanged.

### Simulations from Home: `home.intent` 1.3.0 and `scene.author` 1.2.1 (2026-12-28)

- **Rules:** `simulationRequest` (`packages/types/src/dto/lesson-wizard.ts`) recognises "simulate…", "build a simulation of…" and similar. Home then opens the Scene Builder, which sends the request once. A lesson that contains a simulation is still a lesson.
- **Prompt:** the router has a `simulation` intent for wording the rules don't recognise. In a chat it is offered as a link, because building costs credits.
- **`scene.author` 1.2.1:** if the repair pass fails, a first answer that already shows something is kept. The prompt is unchanged.
- **Waiting for answers (`lib/ai.ts`):** up to four failed status checks in a row are ignored.

### Attached material: `lesson.content` 1.6.0 and `lesson.outline` 1.2.0 / prompt set 1.3.0 (2026-12-28)

The words of attached files now reach the AI. Before, only the files' ids were saved on the lesson.

- **Input:** `attachedSources` (`apps/web/server/api/lib/source-text.ts`) loads the teacher's own ready sources; `sourceExcerpt` (`source-excerpt.ts`) picks the passages that match the topic, objectives and sections. Limits in characters: outline 4,000; each writing call 6,000; each slide call 1,800, chosen for its section; each quiz check 1,500, chosen for its question.
- **Prompts:** the material is quoted as reference text, not instructions. Facts come from it first; general knowledge fills gaps. The quiz check sees the material but still not the answer key.
- **Contract:** the outline route refuses while a file is still being read, or could not be read, and returns `sources: { used, unread }`. A build reports a `sources` progress step.
- **Cost:** the extra input tokens are charged as usual (about 15 credits for a full writing excerpt, 5 for a slide excerpt).
- **Compatibility:** additive, with no migration or worker change. Lessons without attachments get the same prompts as before. Reading files (`extract` tasks on the `learning` queue) is still the Leo worker's job.

### A lesson request without a topic (2026-12-28)

"Create a lesson" used to start a lesson called "Lesson", and the goals step then invented a subject. `lacksTopic` (`packages/types/src/dto/lesson-wizard.ts`) now notices this and Leo asks "What should it be about?", keeping any class or length already given. An attached 3D model supplies the topic. Mid-conversation the request goes to `home.intent` with the history, which may find the topic there. No prompt or output format changed.

### `lesson.content` 1.7.0 and the 3D model plan (2026-12-28)

Builds took up to five minutes when the AI service was slow, and the host stops a request after 300 seconds, so some never finished.

- **Time budget:** a build has 245 seconds (`RUN_BUDGET_MS`). AI steps that can't finish by then are skipped and the lesson is saved with its outline or template wording; the slides step says so.
- **Fewer repeats:** the slide prompt gives each template heading as `purpose`, not `question`, so the model writes its own. A heading that still repeats the template is written from the slide's facts; the whole deck is no longer asked for again.
- **Usable parts are kept:** answers are read by `lesson-answers.ts`. A faulty quiz question is dropped alone, overlong slide text is cut at a word, and an unusable field keeps the template's. Before, any of these discarded the whole answer. Quiz explanations are asked for in one sentence.
- **Order:** quiz questions are checked as soon as they arrive, while the other parts are still being written.
- **Waiting for a worker:** inside a build a queued call waits 75 seconds, not 25, because the build's own calls can keep every worker busy.
- **Call records:** `chat` payloads may carry `trace: { step, label, run }` for the harness map. The worker ignores it.
- **3D model plan (`model-plan.ts`, unversioned):** asks for things rather than processes, with the lesson's main subject first; temperature 0.2 to 0.
- **Compatibility:** output schema, stored lessons and the worker are unchanged. `generationProvenance` records 1.7.0.

### `home.intent` 1.2.0 (2026-12-28)

- **Less routing by AI:** the workspace calls the route only when `promptIntent` (`packages/types/src/dto/lesson-wizard.ts`) isn't sure. A greeting or a plain lesson request makes no AI call.
- **Prompt:** Leo answers the question itself, usually in one to four sentences, and asking about a topic no longer counts as asking for a lesson. `maxTokens` goes from 350 to 700 and temperature from 0 to 0.2.
- **Input:** an optional `history` (up to 8 messages of 1,500 characters) lets "make a lesson on that" name its topic.
- **Output:** an unusable `format` (such as the word "null") becomes null instead of discarding the answer. `reply` may be 2,000 characters.
- **Calling the AI (`lib/ai.ts`):** jobs are queued in one database round trip, polled sooner, and charged after the answer is returned. Calls of up to 1,000 tokens are queued while the balance is checked; if the balance is too low the job is closed and the call fails. A call the worker claims in that moment may still run, uncharged. Payloads and the worker are unchanged.
- **Compatibility:** additive, with no migration. Learning goals from `lesson.focus` now go into the brief without being picked; its prompt is unchanged.

### `lesson.chat` 1.0.0 and `home.intent` 1.1.0 (2026-12-28)

Talking to Leo and asking Leo to build are now separate.

- **`lesson.chat` (new):** the planner's turn route was rules only. Leo now reads messages the rules can't settle, and answers questions from the outline, the models and the last six messages. The answer schema has no "build" value, so the AI cannot start one; a go-ahead is recognised by rules or a click. One `chat` call, `maxTokens` 350, 20 s timeout, `feature: 'lesson_chat'`, charged per token. On any failure the rules decide.
- **Finished lessons:** a new `built` stage and `revise_lesson` action. Previously every message after a build queued a full rewrite; now only a request for a change does.
- **`home.intent` (1.1.0):** adds the `chat` intent with a short `reply`, shown in the lesson workspace chat. `maxTokens` goes from 120 to 350. Topics still go to the lesson planner.
- **Call records:** an `ai_call` job row now carries `<userId>:<feature>` in `entity_id` (it repeated the job id before), so `GET /learning/harness/requests` can list a person's own calls. It returns status and times, never prompts or answers. Payloads sent to the worker are unchanged.
- **Compatibility:** additive. `context` on turn requests is optional, saved conversations are unchanged, and there is no migration or worker change. Lesson writing prompts are unchanged.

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

### `voice.read` 1.0.0 (2026-12-29)

- **What:** one voice for the whole site. The browser cuts a text into pieces of up to 220 characters (the first up to 110), asks for each with `POST /voice` and fetches the next while one plays. The worker's existing `speech` job makes the audio, so the worker needs no change.
- **Voices:** every voice the AI service has for 14 languages (`VOICES`, from `API.md`); the first is the default. A person's own choice (Settings > Voice, `GET`/`PUT /voice/settings`) is in `users.learning_profile.voices`. Trying a voice reads a fixed sample and is free. Malay and Indonesian have none in the AI service and use the device's voice.
- **Lesson voice (2026-12-29):** a teacher can set one voice for a lesson (`definition.voice`, optional). Order: the listener's own choice, the lesson's, the first in the list. A voice that doesn't speak the lesson's language is ignored. Recordings and their keys are unchanged, so the version stays 1.0.0. `writeLesson` copies the value on a rewrite; it is never sent to the AI.
- **Fallback:** the device's voice reads when the person is signed out, out of credits, the queue is busy or a piece takes over 20 seconds. The AI voice is tried again after two minutes.
- **Storage:** recordings are halved to 22 kHz and kept in `voice_clips` (migration 12) for 120 days, keyed by `VOICE_VERSION`, voice and text. Bump `VOICE_VERSION` when the model or a voice changes. Without the table the voice still works, but nothing is reused.
- **Cost:** 20 credits per 1,000 characters for a new recording, charged to the person who asked; a stored one is free.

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
