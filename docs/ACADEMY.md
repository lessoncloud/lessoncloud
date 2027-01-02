# LessonCloud Academy

Academy is the public Teacher Academy handbook and learning-path site. The signed-in LessonCloud workspace is a different app: that is where people create, present, and study lessons.

Local Academy: `npm run academy:dev` → [http://localhost:3100](http://localhost:3100).  
Local workspace: `npm run dev` → [http://localhost:3000/workspace](http://localhost:3000/workspace).

The documented production host is `academy.lessoncloud.app`.

Level 1 is named **Explorer** in the Teacher Academy course drafts dated 26 December 2026. Level 2 and Level 3 names are still pending. Self-study articles are ungraded. Facilitated workshops have their own credentials.

## Where the content lives

| File | Role |
| --- | --- |
| `apps/academy-app/lib/docs.ts` | Handbook articles, including workspace screenshots |
| `apps/academy-app/lib/explorer-courses.ts` | Level 1 Explorer courses 1.1, 1.2 and 1.3 |
| `apps/academy-app/lib/catalog.ts` | Levels and modules |
| `apps/academy-app/public/docs/` | Screenshots captured from the local workspace |
| `apps/academy-app/components/doc-blocks.tsx` | Renders paragraphs, lists, steps, notes, tables, and screenshots |

Keep article slugs and level ids stable.

## Learning path

One path, three starting levels:

- **Level 1 · Explorer** — three teacher courses, then a first lesson and study session
- **Level 2** — models, labels, scenes, presenting, sharing
- **Level 3** — sources, languages, review, progress and Discover

Each module opens one handbook article. Practice happens in LessonCloud, not in Academy.

Articles use the same shape wherever it fits: what this is, who it is for, do this, check this, and what to try if something fails. Teachers follow a level. Learners start at Study a lesson.

## Level 1 Explorer courses

These articles follow the draft courses. They keep the cautious research wording from those drafts.

| Course | Outcome | Running example |
| --- | --- | --- |
| 1.1 Your first 3D lesson | Plan and run a 10-minute 3D moment on one screen | Human heart |
| 1.2 Questions that get students talking | Start and keep real student talk around a model | Phases of the Moon |
| 1.3 Hold attention without distraction | Hook, guide attention, and cut extras | Why volcanoes explode |

Each course is two hours: five units, then practice and a self-check quiz. The drafts use a pass mark of 7 out of 10. The live site does not mark that quiz yet.

## Handbook index

Start here: `overview`, `getting-started`, `accounts`, `academy-site`  
Learning path: `learning-paths`, `certification-levels`, `level-1`, `level-2`, `level-3`  
Teacher courses: `course-1-1`, `course-1-2`, `course-1-3`  
Create and teach: `create-a-lesson`, `lesson-planner`, `edit-a-draft`, `study-a-lesson`, `present-a-lesson`, `share-and-join`, `languages`, `review-before-teaching`, `progress-and-discover`  
Models and sources: `model-lab`, `labels-and-studio`, `scene-builder`, `vr-and-ar`, `sources-and-folders`  
Reference: `glossary`, `troubleshooting`, `update-levels`

## Workspace labels the handbook follows

These names come from the signed-in teacher workspace:

- Sidebar: Home, Teaching materials, Library, My sources, Discover lessons, Slide templates
- 3D Studio: 3D Model Lab, Scene Builder, Experience Gallery
- Learners see My lessons instead of Teaching materials, and My progress under 3D Studio
- Home prompt: “What shall we teach today?”
- Planner steps: Prompt, Format, Audience, 3D models, Timed outline, Interactive lesson
- 3D Model Lab chooser: Upload a file, Model library, Sketchfab, plus practice models
- Teachers who open `/workspace/progress` see Teaching workspace, not learner progress

In-app Docs at `/workspace/docs` are short guides. Academy holds the longer handbook and the teacher courses.

## Screenshots

Captured from `http://localhost:3000/workspace` on 26 December 2026, signed in as a new teacher workspace.

| File | Screen |
| --- | --- |
| `public/docs/home.png` | Home |
| `public/docs/planner.png` | Lesson planner, step 1 |
| `public/docs/lessons.png` | Teaching materials |
| `public/docs/library.png` | Library |
| `public/docs/sources.png` | My sources |
| `public/docs/discover.png` | Discover lessons |
| `public/docs/templates.png` | Slide templates |
| `public/docs/model-lab.png` | 3D Model Lab chooser |
| `public/docs/scene-builder.png` | Scene Builder |
| `public/docs/gallery.png` | Experience Gallery |
| `public/docs/workspace-docs.png` | In-app Docs |

Refresh a screenshot when the matching workspace screen changes, then update the article caption if the labels changed.

## Hosting

Academy is a separate Next.js app (`apps/academy-app`) and its own Railway service. It has no sign-in of its own and does not store lesson files. The header asks lessoncloud.app who is signed in (`components/account-menu.tsx`, `GET /api/v1/auth/me?optional=true` with the browser's cookies) and shows their name, a link to their workspace and Sign out; otherwise a Sign in link. In production `https://academy.lessoncloud.app` must be in the web app's `CORS_ORIGINS`.

## Creating on LessonCloud v1.0.0

Apply migration 07 to enable registration. The Academy app serves /workshops, /profile and /credentials/[id]. The web app handles authentication and all writes. Set ACADEMY_TRAINER_IDS on web to a comma-separated list of approved user UUIDs. PlatformAdmin accounts can also host.

1. Create a run in Trainer desk and show the six-character code. Attendees sign in, join and save each step. Preview records nothing.
2. Use the 44-slide trainer deck alongside the attendee steps. Tool buttons launch the workspace in a new tab. Refresh attendance and export the roster as needed. Closing registration preserves existing access.
3. Release Day 2 from Trainer desk before slide 28. Attendees refresh and resume. At slide 38 explain that classroom follow-up is optional. The final save on slide 44 issues the credential immediately.
4. Anyone with the certificate URL can verify the recipient, workshop version and date. Keep participant exports private.

The shared pathway lives in packages/types/src/academy.ts. Preserve saved indices when revising content. The four bundled GLBs are CC BY 4.0 with source and artist links in components/workshops/model.tsx.

### Pioneer hosting

Approved Pioneers can open Manage workshops in Pioneer Circle. Creating a workshop asks for its name, institution, venue (optional), city, country, from and to dates, how it runs (in person, online or both) and expected attendees (optional), plus an optional meeting link for online or mixed workshops; these need migrations 09 and 10. The new code shows on screen and is emailed to the host with its joining link. Copy ID shares the six-character code. Copy joining link (`/workshops?code=XXXXXX&join=1`) signs the attendee in if needed and joins them in one step. Only the host sees that workshop’s roster.

Once Day 2 is released, the host can confirm in-person completion. This issues the certificate and closes editing without filling in missing responses. The first qualifying completion (online or confirmed) grants an approved Pioneer host 5,000 credits. The certificate and grant share a transaction. The unique ledger key is `workshop-reward:<workshopId>`.

### What administrators can do

The admin portal's Academy page lists every workshop, certificate and host. Cancelling a workshop, withdrawing a certificate and stopping a host are audit events (`packages/db/src/academy-decisions.ts`): the newest event decides, and the web routes check it. A cancelled workshop keeps its records and shows "(cancelled)" after its name. A withdrawn certificate's public page says it is no longer valid. A workshop can't move to another host once its reward was paid, or it could be paid twice. Neither a cancellation nor a withdrawal takes back a hosting reward.
