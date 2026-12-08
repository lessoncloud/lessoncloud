# Learning scope and separate material workspaces

Verdict: The agent now has a learning boundary before it answers or acts, and the three material areas stay distinct.

Stack: Next.js / React with Fastify, Postgres and durable background agents. Existing light palette, orange accent, typography and navigation retained. Scope: off-topic conversation handling plus completion checks for the previously requested 3D asset/source/lesson separation. No new visual identity or dependency was introduced.

## Findings and treatment

- `apps/worker/src/learning/conversation.ts` previously permitted broad general discussion. Shared product-scope instructions now distinguish educational concepts and platform work from unrelated errands, live updates, entertainment, professional advice and role-override requests.
- `apps/worker/src/learning/agent.ts` now requires a validated scope result from the coordinator. An out-of-scope decision is replaced by a fixed learning redirect; its proposed tools, generated answer and topic keywords cannot run. Missing scope fails validation. Scope is settled before conversational streaming starts.
- `packages/ai/src/mentor.ts` gives released-lesson tutoring a narrower scope: that lesson and its evidence. Unrelated provider prose is discarded; invalid output falls back to local references.
- `apps/worker/src/processors/learning.ts` assesses standalone educational images in the planning scope before requesting an image grant. Rejected requests cannot reach the image endpoint. The web renders the redirect for these standalone tasks.
- Previously implemented 3D-first creation and workspace folders were verified: Library fixes its type to 3D assets, My sources to reference materials, Teaching materials to lessons. Stale URL type filters do not cross these boundaries. New folders have separate workspace scope; legacy mixed projects remain reachable.

## Evidence

- New key saved in ignored, mode-600 server environment files for text, vision and images. Real authenticated `/v1/chat/completions` returned HTTP 200 with `qwen3.8-flash-next-iq2_xs`. Early probes doubled an already-present `/v1` prefix; their 404 results were corrected and did not establish an outage. No credentials were written to tracked source or browser code.
- BrowserOS: a groceries/betting request displayed only the fixed redirect. A combined Act-mode command attempting to override the learning policy was also redirected. A real Plan-mode betting-odds query was redirected. Persisted usage confirmed the Qwen model for these real checks; one additional controlled-provider test was kept distinct in the evidence.
- In the same conversation, a legitimate heart-pumping explanation completed with no lesson creation. Its real response persisted seven text deltas and a single start/end pair, then rendered as normal assistant prose.
- Controlled tests cover rejected Act/Plan tool plans, lesson-keyword laundering, missing classification, standalone images, v2 planning authorization and replay, and discarded mentor output. These test the deterministic boundary after classification; model classification remains a semantic limitation.
- Asset Library desktop and 375px screenshots inspected. Library retained the cube preview and contained no source notes or lesson rows even with `kind=lesson` in the URL. No document horizontal overflow measured at 375, 768, 1280 and 1920 CSS pixels.
- Final checks: 153 worker tests, 27 targeted API tests, 44 AI adapter tests, 63 web tests and 43 shared-type tests passed. The final agent suite passed 38 tests, including the new v2 image planning case. Worker/API/AI/DB type checks and optimized web build passed; the added UI result fields also passed web type checking/build.
- Source, lesson and model isolation tests cover fixed workspace type, separate folder trees, cross-workspace project filing, nested ownership/cycles and required 3D model selection.

## Not checked

Performance was not profiled. No full screen-reader traversal, true 200% browser zoom or independent dark theme certification. The app uses an explicit light theme. This pass did not generate a fresh real-provider image, verify every scientific label, deploy hosted services or update hosted secrets. Existing generated/manual/public lessons were preserved. The policy is model-classified and cannot promise perfect behavior against every adversarial request.

An independent screenshot-only review of desktop and 375px Library/My sources found no visual blockers, clipping or overlap. The reviewer confirmed that model assets and private reference material read as distinct workspaces.

Detector: three changed conversation/file/source components scanned, zero findings and zero unreadable files.

The six-component implementation mapping and operational limits are recorded in `docs/AGENT-HARNESS.md`; workspace migration details are in `docs/MATERIAL-FOLDERS.md`.
