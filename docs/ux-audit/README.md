# LessonCloud UX audit

23 December 2026 · Local development build · Chromium

**Release decision** — Hold sign-off on database-backed journeys. The model gallery and viewer worked with live MSS data. The public lessons request returned HTTP 500. A read through the signed gateway received an HTML bot challenge instead of database results. The UI now provides recovery options, but it cannot restore that service.

## Findings and fixes

| Priority | User impact | Change and verification |
| --- | --- | --- |
| P0 · Open | People cannot reliably retrieve lessons. Successful account and workspace journeys remain unverified. | Hosting owner should investigate the bot challenge on the signed gateway path, keeping signed access in place. Recheck the public list, a published lesson and a private workspace before sign-off. |
| P1 · Fixed | On a 320 px phone the chat settings control overlapped Send. | Tools wrap and the prompt fits the input. Measured the button bounds at 320 and 1366 px. |
| P1 · Fixed | Opening annotations obscured the model in landscape. At 320 px the viewer title and controls collided. Escape dismissed the entire viewer and lost the starting card. | Separated the model and caption in short landscape windows, stacked narrow controls, and added a separate annotation dialog. Verified Escape twice and focus return in Chromium. |
| P1 · Fixed | Switching from signup to sign-in could lose a lesson invitation. A visitor without a code saw a promise that a lesson was waiting. | Preserved the lesson join destination and clarified the no-code path. Verified the generated return link using a sample code. |
| P1 · Fixed | Unavailable lessons showed a server error. Other resource pages could leave people without a useful way back. | Added contextual headings, retry and return links for lessons, drafts, library models and saved studios. Checked the live public error and simulated workspace failures. |
| P1 · Fixed | Administration showed zero counts while the request was pending. The audit ledger could also show a false zero. | Only display available counts. Removed internal requirement identifiers and made loading and failure messages distinct. |
| P2 · Fixed | The homepage hid Explore on mobile. The 404 page sent visitors toward a restricted console. | Restored mobile navigation, linked directly to the lessons tab and added public recovery destinations. |
| P2 · Fixed | Skip links had no target on lesson join and Google setup. Some controls had accessible names inconsistent with the visible label. | Added main targets, corrected wizard, example and history labels, and changed the Explore result announcement to a live heading. |
| P2 · Fixed | Low contrast affected homepage step numbers, the workspace breadcrumb, profile text and error labels. | Darkened text and status colors. Rechecked the affected surfaces with axe, including a simulated expired Google session. |
| P2 · Fixed | Account setup described a symbol requirement absent from the application schema. Password mistakes were hard to inspect on mobile. | Signup and invitation forms share the existing validation schema, an inline explanation and a visibility control. Tested invalid input, correction, and show/hide. No account was created. |

## Visual checks

[Explore at 1366 px](explore.jpg) · [Joining without a code](join.jpg)

![Explore on desktop with thumbnails, subjects and a search field](explore.jpg)

The Mars example shows the same marker in both orientations. The caption scrolls independently when space is limited.

| Portrait, 390 × 844 | Landscape, 844 × 390 |
| --- | --- |
| ![Mars with the annotation below the model](portrait.jpg) | ![Mars with a separate caption on the right](landscape.jpg) |

## Coverage and limits

**Running app.** Reviewed the homepage, sign-in, Google setup, signup, both join paths, Explore, the lesson tab, an unavailable public lesson, a missing route and unauthenticated console redirects. Checked 320 and 1366 px widths, with additional viewer checks at 375, 390, 844 and 1280 px. Tested search, filter reset, sorting, additional results, fullscreen, annotations, tab history and focus restoration. Switching tabs retained search state and produced no additional document requests. Tested the failed lesson list live and simulated populated and empty responses.

**Isolated workspace previews.** Exercised 23 views at 320 and 1366 px with the application components and stylesheet, a synthetic session, mocked routing and stubbed network responses. The preview used empty, loading and failure states. Dynamic child modules were stubbed. This covers the surrounding UI, not successful editing, saving or publishing.

- Learner and account views included My lessons, Discover lessons, Help, Join, Library, Notifications, Progress, Settings, Sources, Institution and the lesson player.
- Authoring included Annotation Studio, model details, saved studio, the wizard, manual editor, chat, saved draft and model search.
- Administration included team administration, analytics, the audit ledger and platform administration.

**Verification.** Ran axe-core checks and measured page overflow. The follow-up scans of the 23 isolated views reported no violations at the two test widths. Checked keyboard containment in mobile navigation through 22 Tab presses, then Escape and focus return. Web lint, TypeScript and whitespace checks passed. Automated checks cannot establish accessibility conformance.

## Follow-up design work

The hosting incident is deferred. These changes use existing endpoints. No database, gateway or hosting configuration changed.

| Area | What changed | Evidence |
| --- | --- | --- |
| Lesson discovery | Both search fields now send the query to the existing lesson list endpoint after a short typing delay. A result can come from outside the original 50. Search and general empty states have different next actions. Lesson cards show audience, author, summary and duration when supplied. | A fixture returned a lesson only when the query was supplied. Clearing the search restored the original list. [Lesson gallery with sample data](lessons-sample.jpg) |
| Model browsing | Refined title matching for biology, astronomy and engineering. A placeholder reserves thumbnail space while images load. | Checked the live MSS gallery. Titles are still a heuristic, particularly for interdisciplinary models. |
| Viewer | Added arrow-key rotation, plus/minus zoom, desktop zoom buttons, translated marker labels and language names. Changing the viewport preserves camera direction. | Chromium touch emulation moved a projected marker on drag and again on pinch. Keyboard rotation and zoom changed the camera projection. Hindi annotation text and the nested list passed automated checks. |
| Notifications | Unread now queries the unread list instead of filtering only the latest page. Older updates can load progressively. Long titles wrap, and narrow layouts keep the read action below the message. | The fixture had 20 read items followed by an older unread item. Loading more showed 21, and Unread showed exactly one. [Mobile inbox with sample data](notifications-sample.jpg) |
| Files | The page checkbox shows a mixed state. Source selection explains the 20-file limit and excludes unready rows from the bulk calculation. | Selected three example rows, deselected one and verified the mixed state. [File selection with sample data](files-sample.jpg) |

The mobile inbox and file screenshots use an isolated preview. Their header icons and navigation were rendered with sample account data. The lesson gallery screenshot uses example content in the running application.

## Remaining verification

1. After gateway recovery, use a test workspace to open an invitation, resume a lesson, save progress, reopen a draft and verify role-specific navigation. Confirm counts against populated admin records.
2. Check a populated model library, annotation authoring, uploads, publishing and permission errors with teacher and learner accounts. No live account changes, uploads, messages or permission changes were made during this review.
3. Test touch rotation, pinch zoom, keyboard entry and fullscreen on physical iOS and Android devices. Review reading order and marker announcements with VoiceOver and TalkBack.
4. Review subject assignments with educators. Topics currently come from model names. Each search now covers matching titles and summaries through the existing API. The endpoint returns up to 50 matches per query. Verify against real content after recovery and revisit server pagination if broad searches exceed that limit.
