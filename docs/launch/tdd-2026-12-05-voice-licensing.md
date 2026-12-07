# TDD09 and TDD10 verification, 5 December 2026

## Scope and result

The initial recorded-clip voice path and the licensing recovery fixes are implemented. Local tests use an isolated PostgreSQL database (`void_tdd0910_1205`), simulated ElevenLabs responses and a simulated chain. **Neither checklist is signed off as a live provider/testnet check.** No ElevenLabs key was supplied to this test run; no paid speech call or Fuji transaction was submitted.

## TDD09 — initial voice path

`LessonVoice` appears in the authorized lesson study help panel. It records a WebM clip of at most 29 seconds and sends it to an authenticated API route. The API checks release access, reserves a short-lived voice session under a PostgreSQL user lock, sends the audio to ElevenLabs Scribe v2 STT, answers from the released lesson through the existing tutor in English or Hindi according to detected speech, sends the answer to ElevenLabs Multilingual v2 TTS, and returns MP3 audio and text. Stop aborts the browser request and marks the session cancelled; the server rejects a late result. The typed question and text answer remain usable if speech is unavailable. This is a bounded clip exchange, not realtime partial-transcript streaming.

Playback is exclusive in the lesson voice panel: recording stops earlier audio, narration and replies replace rather than overlap, and Play reply always targets the tutor reply rather than the last narration. Hindi tutor answers are requested as short Devanagari-only speech; a mixed Latin-script answer is rejected for a Hindi fallback message instead of being read aloud as a bilingual reply.

The API accepts only WebM or WAV, caps upload bytes, validates section access, and blocks unrevealed quiz explanations. It never stores microphone audio or transcripts. It records one usage row per completed STT/TTS call, with provider request IDs when present and submitted TTS character counts. The STT seconds are a client-recorded duration estimate; reconcile against the ElevenLabs dashboard before claiming an invoice amount. A cached English section narration stores the generated MP3 under the immutable release, section, content, voice and model hash; cache hits make no new TTS call. A per-account active-session limit defaults to two and is enforced across API processes. The provider's separate account rate/concurrency plan must be read from its dashboard.

| Capability | Initial path | Provider availability from documentation |
| --- | --- | --- |
| Speech input | WebM/WAV clip, auto-detect language, 30-second API ceiling | ElevenLabs Scribe v2 supports many languages; verify each intended language with recorded samples |
| Tutor | Released lesson context, English or Hindi answer; local text reference fallback | Requires a configured text provider for generated answers; Hindi fallback explains when a reliable answer is unavailable |
| Spoken reply | English or Hindi MP3, following detected input | ElevenLabs Multilingual v2; other output languages are not enabled in this initial UI |
| Reusable narration | English release-section MP3 cache | Other-language narration and realtime streaming remain VS07 work |
| Interruption | Stop recording, abort in-flight HTTP, cancel session, stop playback | A provider request already accepted may still incur usage; no cross-process provider cancellation claim |

The original synthetic sample recording is `.audit/tdd-2026-12-05/voice-question.wav` (SHA-256 `26ccba0a59227298584a3310a01477ad0e7f1fe2e938c3cec0b8134b017f771d`). It says “Explain the main idea of this lesson.” It has not been sent to ElevenLabs. The automated test sends a synthetic recorded blob and receives simulated transcript/audio, then verifies 1.8 client-reported STT seconds, one TTS character count, cache reuse, cancellation, admission, and unauthorized access.

Verification: `apps/api/test/voice-path.test.ts` (7 tests, including Hindi input and a TTS outage with a retained text answer), `voice-provider.test.ts` (3 tests), and `packages/ai/test/mentor-language.test.ts` (2 tests for the Hindi tutor prompt and fallback). The isolated database migration and RLS application succeeded. Live evidence still required: a real STT→tutor→TTS recording, interruption during provider work, at least one non-English input sample, provider error sample, dashboard usage reconciliation and account limits. Do not claim 100 live voice sessions from this check.

## TDD10 — licensing and provenance

Asset versions carry an immutable content address plus optional source URL, licence and attribution. Asset publishing now requires an explicit rights confirmation. If a version has a source URL or identifies Sketchfab/Poly Pizza as its source, its source URL, licence and attribution must all be recorded before publication. The audit event retains the assertion and provenance fields. This is author attestation; an independent review must verify that the source actually permits retention, redistribution and the selected downstream licence. Lesson publication already requires a rights review check; lesson release fingerprints, terms hash and generation identity are bound to the reviewed learner-facing definition.

The asset worker now uses the **receipt's actual token ID**, the recorded approving assessor ID and source licence/attribution in metadata, confirms the metadata transaction before publication, checks the on-chain asset ID/content address/terms on recovery, and searches the full registry on retry. The local retry test forces metadata failure after a mint: the asset stays approved, no licence row is created, retry adopts the same token, installs metadata and publishes exactly once. Lesson simulated-chain tests cover private, pending, confirmed, duplicate, withdrawal, republish and interrupted metadata recovery. The contract suite passes 36 tests, including publisher permissions and revocation.

| Evidence item | Local result | Live sign-off requirement |
| --- | --- | --- |
| Asset fingerprint | Pinned CID recorded on asset version and mint payload | Compare object bytes/hash, version row and Fuji token |
| Lesson fingerprint | Canonical SHA-256 and terms hash stored on immutable release | Compare release metadata endpoint and Fuji record |
| Issuer and signer | Production Compose injects `PLATFORM_SIGNER_SEED` into worker only; API entry excludes it from local env loading | Inspect deployed service variables and on-chain publisher role without revealing key |
| Pending/confirmed/failed | Simulated API/worker tests pass | Capture live job IDs, transaction hashes, receipt status and explorer links |
| Duplicate/retry | Simulated interrupted mint/metadata retry uses one token | Repeat on Fuji after worker interruption |
| Withdrawal | Simulated revocation and immediate public-listing removal | Capture Fuji revocation receipt and verify public access is gone |
| Source rights | UI attestation and imported-source metadata gate | Human review of every third-party licence and retained-source rights |

Local test references: `apps/api/test/asset-license-retry.test.ts`, `apps/api/test/lesson-licensing.test.ts`, and `packages/contracts/test/`. There are **no Fuji transaction references** from this run. A read-only `eth_chainId`/`eth_getCode` check against the Fuji public C-Chain RPC returned chain ID 43113 and **zero code bytes** at the currently configured `CONTRACT_ADDRESS` (`0x5fbdb2315678afecb367f032d93f642f64180aa3`). This is a local Anvil-style address, not a live Fuji registry. A funded authorized publisher and a deployed registry address are required before a live mint. A submitted transaction is not confirmation, and a confirmed token is not proof of third-party rights.

Provider references: [ElevenLabs STT](https://elevenlabs.io/docs/api-reference/speech-to-text/convert), [ElevenLabs TTS](https://elevenlabs.io/docs/api-reference/text-to-speech/convert). Configure `ELEVENLABS_API_KEY` in the server environment; `ELEVENLABS_VOICE_ID` defaults to the voice ID used in the official TTS example. Live voice quality, credits, billing, account limits and language coverage still need verification with the user's key.

The November deployment cost workbook still models Sarvam and is stale for the selected provider. Refresh its speech prices and account limits from the ElevenLabs plan before using it for launch budgeting.
