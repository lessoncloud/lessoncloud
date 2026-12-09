# Learning agent harness

Reviewed 5 December 2026 on `codex/self-hosted-agent-harness`. These changes are local; the previously deployed release is not updated automatically.

## Research and design decisions

[Anthropic's effective agents guidance](https://www.anthropic.com/research/building-effective-agents) recommends starting with the simplest composable pattern that solves the task. This platform already has a bounded specialist workflow, so replacing it with an unrestricted autonomous loop would add risk without solving the observed bugs. Exact greetings, thanks and capability questions now have a deterministic conversational path. Mixed requests such as “hi, create a lesson” still reach the coordinator.

[Effective harnesses for long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents) emphasizes durable progress and artifacts across execution boundaries. [Managed Agents](https://www.anthropic.com/research/managed-agents) separates the session, harness and execution environment. Here the database owns conversations, events, approvals, attempts and artifacts; the browser observes them, and the worker executes them. The implementation retains BullMQ/Inngest and the existing database checkpoints rather than adding another runtime.

[Temporal's durable execution model](https://docs.temporal.io/durable-execution) informs the checkpoint/replay principle: resume completed work from persisted results and retry bounded failed operations. This application does not use Temporal. Its existing outbox, leases, immutable approval manifests and committed artifacts provide these mechanisms, with separate reservations for model attempts.

[AI SDK's stream protocol](https://ai-sdk.dev/docs/ai-sdk-ui/stream-protocol) and [resume-stream guidance](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-resume-streams) distinguish visible text deltas, persistent messages, reconnect and explicit cancellation. We use the existing authenticated SSE endpoint and provider adapter. Planner JSON, reasoning fields, tool arguments and unvalidated lesson definitions are never sent as visible response text. A provider that ignores streaming and returns JSON produces one complete delta; the UI does not simulate typing.

## Flow

```mermaid
flowchart TD
  User[Message in Plan or Act] --> API[Authenticate, check owner and revision]
  API --> Session[(Persist user turn and task)]
  Session --> Outbox[Durable outbox and queue]
  Outbox --> Worker[Worker restores task and checkpoints]
  Worker --> Social{Exact social turn?}
  Social -->|Yes| Reply[Save natural reply without model call]
  Social -->|No| Context[Load permitted sources and conversation]
  Context --> Coordinator[Validate bounded action graph]
  Coordinator --> Mode{Requested action and mode}
  Mode -->|Conversation in either mode| Text[Generate visible response]
  Mode -->|Plan a tool action| Preview[Save plan and questions]
  Preview --> Choice[User reviews and chooses Create]
  Choice --> API
  Mode -->|Authorized Act action| Step[Manifest, attempt budget and step lease]
  Step --> Tools[Lesson, revision, model lookup, labels or image]
  Tools --> Validate[Validate and commit private artifact]
  Validate --> Reply
  Text --> Provider[Self-hosted provider, governed fallback]
  Provider --> Events[(Persist attempt ID and text deltas)]
  Events --> SSE[Owner-scoped SSE with cursor replay]
  SSE --> UI[Render live assistant response]
  Text --> Reply
  Reply --> Session
  Session --> UI
  Stop[Explicit Stop] --> Cancel[Persist cancellation and abort active reply request]
  Cancel --> Worker
```

## Conversation and permissions

- “hi” returns a saved assistant reply without requiring sources, a selected model, or an available AI provider.
- General explanations can use model knowledge and must not claim outside verification. Questions about attached material remain grounded in supplied passages; fabricated citations and claims of successful tools are prohibited.
- Follow-up response prompts include recent conversation messages, the current question, selected lesson and supplied passages.
- The recovery rule for a missed lesson command accepts only a conservative direct imperative. Questions about creating lessons, quoted commands and “do not create a lesson” cannot trigger that keyword fallback.
- Plan mode can explain and discuss without a content approval dialog. A narrow internal `conversation` authorization permits only a `respond` step in an `agent_turn` with persisted Plan mode. It cannot authorize lesson, image or annotation tools.
- Plan mode tool requests produce a reviewable plan. Act mode delegates bounded private work; publication, ownership and source/license checks retain their existing gates.

## Streaming and recovery

The OpenAI-compatible adapter consumes SSE; native Ollama consumes NDJSON. It handles split UTF-8 bytes and delimiters, usage records, terminal markers, incomplete streams, deadlines and fallback. Only visible content is emitted. A failed consumer or explicit cancellation is not retried against another provider.

Each provider attempt emits `text-start` with a fresh attempt ID. Batched `text-delta` events and a partial task snapshot are committed in the same database transaction. `text-end` flushes the final batch. The writer bounds visible replies to 16,000 characters and checks task state under a row lock. A new fallback attempt replaces its predecessor's partial text.

The browser deduplicates by event sequence and attempt ID. Native EventSource reconnect remains enabled; `Last-Event-ID` and the explicit cursor resume replay. The server drains all event pages before sending a terminal marker, including runs with more than 200 events. Responses send headers immediately, disable proxy transformation/compression, and respect socket backpressure. Polling provides a separate recovery path using the stored partial response.

Closing or reloading a browser does not cancel the durable task. Explicit Stop persists cancellation. During a conversational provider call, a worker monitor checks for cancellation every 750 ms and aborts the HTTP request, including while the provider is silent. Database state also prevents late text or final assistant writes from overriding cancellation. This monitor is specific to streamed conversational responses; cancellation of other tools continues to use their existing task/step checks and bounded timeouts.

Completed conversational responses do not display a misleading “Ready for your review” workflow panel. Partial responses are marked interrupted or stopped if their task terminates unsuccessfully. Structured lesson creation continues to show progress and then a validated artifact, rather than streaming incomplete JSON into the page.

## Verification

Regression coverage includes a greeting with no provider, natural/mixed intent boundaries, conversation follow-ups in Plan mode, narrow Plan authorization, split provider frames, UTF-8, hidden reasoning, Ollama streaming, buffered providers, fallback reset, failed consumers, persisted snapshots, cancellation, SSE replay beyond 200 events, reconnect cursors, disconnect without cancellation and owner isolation.

The worker tool suite also exercises private lesson generation, revisions, source extraction, annotations, linked model lessons, image generation contracts, image attachment, checkpoint replay, outbox delivery and evaluation. Provider contract tests use controlled responses; these are distinct from real endpoint checks.

Local BrowserOS verification uses a disposable teacher account and the configured self-hosted endpoint. A greeting and heart-pumping explanation completed. A Plan mode heart-valve question completed without an approval prompt. Persisted real responses contained multiple text deltas (7 and 3 in the first two successful explanations), confirming incremental provider output. Plan mode produced questions and a final reviewable lesson plan; choosing Create completed Act execution and saved a private five-section heart lesson, displayed in the lesson preview.

A real explanation-only request reproduced the old negation bug and was explicitly stopped. After the routing fix, repeating that request and reloading the page completed with `action: respond`, no lesson ID and 17 persisted text deltas. The stopped run remained cancelled with no final lesson ID. These browser observations are separate from the controlled in-flight cancellation test, which verifies abort while a provider is silent.

| Check                                          | Result                                 |
| ---------------------------------------------- | -------------------------------------- |
| Full worker suite                              | 139 tests passed across 20 files       |
| AI adapter suite                               | 44 tests passed across 3 files         |
| Full web unit suite                            | 55 tests passed across 14 files        |
| Learning API, telemetry, activities and mentor | 17 tests passed across 4 files         |
| Database harness                               | 15 tests passed                        |
| AI, DB, API, worker and web type checks        | Passed                                 |
| Optimized production web build                 | Passed in an isolated output directory |

The API suite uses a disposable author so local jobs and other suites cannot exhaust its concurrency quota. No existing user's queued tasks are deleted to make tests pass. Existing staged deployment changes are preserved, and this pass does not redeploy the hosted services.

## Operational boundaries

This is a targeted repair and verification pass, not evidence that every possible AI request is correct. Model availability and latency still depend on the externally hosted endpoint and its tunnel. Application durable state cannot guarantee a provider's answer quality. Image jobs remain gated by the configured availability flag; no production flags are changed by local QA. External Sketchfab access, scientific label accuracy, on-chain publishing and hosted proxy behavior require their own environment-specific checks.

Existing evaluation and prompt-governance mechanisms remain in place. This change does not enable unsupervised prompt/policy rewriting or claim autonomous self-improvement. Improvements should be promoted through regression cases, evaluation evidence and reviewed configuration changes.

## Explicit mode commands and folder tools — 5 December follow-up

A direct instruction such as “Switch to Plan mode” changes the server's persisted task mode and synchronizes the composer. Mode-only commands return a saved confirmation without an AI call. A combined command retains its remaining request, so “Switch to Plan mode and prepare a lesson…” still enters structured planning. Negations, quoted commands, conditional switches and ordinary discussion of modes cannot silently elevate execution authority. Duplicate message delivery returns the original saved mode.

Response prompts include current mode, audience, duration, visual preferences and working folders; clarification should address missing information rather than ask again for supplied choices. Numbered questions separated by blank lines remain one ordered list in the UI.

The agent can now create nested folders, organize selected owned files with Add/Move semantics, rename folders and move folders. It receives owned folder context and uses the same owner/cycle validation as the file browser. Plan mode reviews these operations before execution. These are bounded platform tools, not arbitrary operating-system capabilities. See [Material folders](MATERIAL-FOLDERS.md).

Final local follow-up checks: 145 worker tests, 60 web unit tests, 43 shared-type tests; API learning-harness integration tests (10); API, worker, web and shared-type checks; and an optimized web build passed. Real browser checks and provider observations are recorded separately in the folder-browser visit report. No hosted deployment was performed.

## Learning scope and the six agent components — 7 December 2026

The supplied core-components diagram is a review framework, not an executable policy source. This pass makes the product boundary explicit: academic learning and practice, 3D lesson creation/study/presentation, educational visuals and management of the user's learning workspace are supported. Unrelated errands, live news/weather/sports queries, betting/trading recommendations, role overrides and requests for personal professional advice are redirected. Educational explanations of the same underlying subjects remain valid. Released-lesson tutoring has the narrower boundary of that specific lesson and its evidence.

| Component                           | Implemented control and evidence                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Instructions, goals, decision logic | Shared learning-scope policy; required coordinator `scope=learning                                                                                                                                                                                                                                                                                                       | platform | out_of_scope`; validated tool graph, six-action budget and explicit Plan/Act authority. Out-of-scope decisions bypass imperative recovery, model selection, tools, answer generation and review. Missing/invalid scope fails validation. |
| Models and reasoning                | Self-hosted text/vision/image credentials are stored only in ignored server environment files; governed provider fallback and time/token budgets remain. No hidden reasoning is displayed. Actual endpoint availability is a separate operational check.                                                                                                                 |
| Knowledge, retrieval, memory        | Owned sources and source passages, bounded ranked retrieval, selected model metadata and recent persisted conversation context. Lesson tutor uses released content. No global or cross-user memory is introduced, and no new fabricated references are permitted.                                                                                                        |
| Tools, APIs, execution              | Bounded private lesson, model, image and folder tools; ownership/license validation; nested folder scopes; durable manifests/checkpoints/leases and replay. Standalone image requests require a valid educational scope decision before invoking the image provider.                                                                                                     |
| Interface and handoff               | Compact streaming chat, explicit Plan/Act controls, clarification/3D model gates, reviewable proposals, Stop and recoverable errors. Out-of-scope direct image tasks show the redirect rather than a missing result. Asset/source/lesson workspaces remain distinct.                                                                                                     |
| Guardrails, permissions, audit      | Classification and reply are saved with the owned run; fixed redirects discard any provider-generated unrelated answer. Scope validation precedes streamed conversation text. Released-lesson mentor returns structured scope and discards unrelated prose; invalid replies fall back to the local transcript. Publication and annotation-review gates remain unchanged. |

The scope classifier is model-based and cannot establish perfect semantic correctness for every adversarial prompt. Required structured output and deterministic routing prevent a rejected or unclassified request from authorizing tools or releasing unrelated text. Regression cases cover both modes, malicious tool plans, misleading lesson keywords, missing classification, standalone images, mentor output and source/asset separation. Provider-prompt behavior needs separate live evaluation when the self-hosted endpoint is reachable.

This does not enable unsupervised prompt/policy rewriting or unlimited autonomy. Existing feedback, evaluation and reviewed promotion mechanisms are the improvement path. The new credentials passed a real authenticated `/v1/chat/completions` request with HTTP 200 and the configured Qwen model. Early probes incorrectly appended another `/v1` to an already versioned base URL; those 404 responses did not indicate a server outage. No hosted deployment or environment mutation was performed.

Final local scope verification: 153 worker tests, 27 focused API tests, 44 AI adapter tests, 63 web tests and 43 shared-type tests passed (330 total). Worker/API/DB/AI/web type checks and an optimized web build passed. Real Qwen usage confirmed out-of-scope redirects in Plan and Act, and a permitted educational reply emitted seven persisted deltas. The disposable scope QA conversation and isolated services were removed. Hosted services were not redeployed.
