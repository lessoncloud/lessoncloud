# Folder workspace and explicit agent instructions

Verdict: Folders now provide a recognizable file workspace, and direct Plan/Act commands control the actual saved execution mode.

Stack: Next.js / React. Treatment: existing light workspace, typography and orange accent retained. The scope is owned learning materials and the conversational agent, not a navigation or brand replacement.

## Findings and treatment

The old folder chips behaved like tags and did not communicate a place containing files. Teaching materials and Library now share a folder sidebar, breadcrumb path, immediate subfolders, file table, search, type filtering and multi-selection. Move replaces file locations; Add to folders preserves them. Folder menus offer Rename, Move and Remove. Removing a folder keeps its materials. Mobile Browse folders collapses the sidebar to preserve reading room.

Nested folders use full paths in destination selectors and Ask AI. Native dialogs support Escape, input focus, return focus and explicit error states. Model file rows retain compact previews. Existing upload, Sketchfab, lesson creation and shared-material entry points remain.

A mode command previously depended on the selected button. The API now resolves explicit direct commands, persists their mode and synchronizes the UI. Mode-only commands do not call a model. Combined mode-plus-lesson commands preserve lesson intent and produce structured planning before content creation. Ordinary mentions, quotations, negations and conditional mode instructions do not silently change execution authority.

The agent receives owned folder context and bounded tools for create, organize, rename and move. Tools reject foreign references and cycles independently of the model. Plan mode reviews changes; Act mode executes requested private work. No operating-system powers or publication authority were added.

## Evidence

- BrowserOS: created Human anatomy QA and a child Heart folder; selected a disposable uploaded source, moved it into the child, and verified the resulting location. Renamed the child to Heart structures QA; the displayed path updated. Escape closed the rename dialog.
- Real self-hosted model: “Switch to Act mode and create a folder … inside Human anatomy QA” completed with the correct parent ID. UI mode changed to Act.
- “Switch to Plan mode” returned a saved confirmation without provider usage. A combined Plan-mode human-heart lesson request opened the structured clarification/visual-selection flow with `action=create_lesson`, `planning=true`, no lesson artifact, and no content creation.
- A real combined request exposed an intent-routing gap; the mode prefix is now removed before conservative lesson-intent recovery. A regression covers it. Blank-separated numbered questions also stay in one ordered list.
- Final browser check caught an argument-order error while adding nested names to the chat folder chooser; it was corrected and the type check and browser reload were repeated.
- Teaching-materials desktop screenshot checked after removing the duplicate first-run hero. Shared lessons retain their distinct view.
- File workspace measured without document horizontal overflow at 375, 768, 1280 and 1920 CSS pixels. Independent screenshot review found no visual blocker on desktop and 375 px, including collapsed/expanded folder navigation.
- API integration: 10 learning-harness tests passed, including ownership, nested folders, cycle rejection, concurrent Add, bulk Move, rollback, exact out-of-range totals and removal preserving files.
- Worker suite: 145 tests passed. Web: 60 tests passed. Shared types: 43 tests passed. API/worker/web/shared-type checks passed. Optimized production web build passed in an isolated output directory.
- Detector: 4 changed UI files scanned, none unreadable. Two minor hits refer to the existing Sparkles import/use on the AI lesson-creation action. Retained as an explicit AI entry point; no decorative sparkle was added to the folder browser.

## Worth keeping and self-check

Content titles, type, location and date make the file list useful without decorative cards. The folder hierarchy remains quiet and familiar. Existing model previews, private ownership, durable runs, explicit cancellation and approval gates remain. No invented data or decorative status dots were introduced. The conversation composer stays compact and tool diagnostics remain collapsed by default.

## Not checked

Performance was not profiled. Full screen-reader traversal, browser 200% zoom, a separate dark palette, every upload format and hosted proxy/deployment behavior were not certified. The workspace uses an explicit light theme. This pass is local; production must apply both folder migrations before deploying these code changes.
