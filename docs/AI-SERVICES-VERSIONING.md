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
| `lesson.content` | `1.2.0` | `1.1.0` | `LessonPlan` schema `2` | Lesson orchestration and prompt passes in `apps/web/server/api/modules/learning-agent/lesson-writer.ts`; queued worker supplies model output. Persisted plans carry `generationProvenance`. Full legacy presentation updates run through the app's tracked lesson writer and return a proposal for teacher review. |
| Asset metadata enrichment | Existing `promptVersion` field | Per suggestion | Asset suggestion DTO | `apps/web/server/api/modules/assets/service.ts` and `packages/types/src/dto/asset.ts`; keep the established field and record its prompt revision when changed. |
| Lesson prompt interpretation / focus | Not yet persisted as content provenance | Not centrally versioned | Wizard/focus DTOs | `lesson-wizard.ts`, `lesson-focus.ts`, and `home-intent.ts`; mostly suggestions or rule fallbacks. Add job and prompt-set IDs when these become durable generated artifacts. |
| Image generation and 3D processing | Worker-owned; not reliably recorded in this repo | Worker-owned | Asset/media schemas | Queued to Leo/Mig. Version worker prompts, model revisions, preprocessing and postprocessing in the worker registry, then return provenance with outputs. |
| Speech recognition, synthesis, and tutor responses | No complete LessonCloud content registry entry | Service-owned | Session/transcript/audio contracts | Add entries when integrated into LessonCloud; record STT, LLM and TTS versions independently. |

`presentationEditorVersion` is an editor-format marker. It is intentionally independent from `generationProvenance`; changing the slide editor does not claim that the model generated the content again.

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

The 3D-first editable presentation prompt and slide enrichment guidance are included in `lesson.content` prompt set `1.0.0`, the bootstrap baseline for this registry. The update path now executes the tracked writer in the app and returns a reviewable proposal, so the service contract is `1.1.0`; this does not change prompt set `1.0.0`. Future prompt edits must bump `promptSetVersion`. Presentation editor changes remain tracked separately by `presentationEditorVersion`.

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
