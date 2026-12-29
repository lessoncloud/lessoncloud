# LessonCloud Academy

Separate Next.js app for [academy.lessoncloud.app](https://academy.lessoncloud.app).

Handbook articles live in [`lib/docs.ts`](lib/docs.ts). Level 1 Explorer courses live in [`lib/explorer-courses.ts`](lib/explorer-courses.ts). Levels and modules live in [`lib/catalog.ts`](lib/catalog.ts). See [docs/ACADEMY.md](../../docs/ACADEMY.md) for the learning-path model, course index, handbook index, and hosting notes.

```sh
npm run academy:dev    # http://localhost:3100
```

Handbook screenshots live in [`public/docs/`](public/docs/). They were taken from the signed-in workspace at `/workspace`.

Level 1 is named Explorer in the course drafts. Level 2 and Level 3 names are pending. Update `lib/catalog.ts` when those names are confirmed. Do not invent credential titles. Do not claim that Academy issues a certificate until that process exists.
