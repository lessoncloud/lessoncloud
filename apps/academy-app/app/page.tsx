import Link from 'next/link';

import {
  CERTIFICATION_LEVELS,
  LESSONCLOUD_ORIGIN,
  displayLevelName,
} from '@/lib/catalog';

export default function AcademyHomePage() {
  return (
    <div className="space-y-12">
      <section className="max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-brand">
          academy.lessoncloud.app
        </p>
        <h1 className="mt-4 font-serif text-5xl leading-tight text-ink md:text-6xl">
          Learn LessonCloud, one skill at a time.
        </h1>
        <p className="mt-5 max-w-2xl text-lg leading-8 text-ink-dim">
          Follow a level, read the handbook, then practise in LessonCloud. Official
          certification names are still pending, so the path uses Level 1, Level 2, and Level 3.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/docs/getting-started"
            className="rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dim"
          >
            Start here
          </Link>
          <Link
            href="/paths"
            className="rounded-control border border-hairline px-4 py-2.5 text-sm font-semibold text-ink"
          >
            Choose a level
          </Link>
          <Link
            href="/docs"
            className="rounded-control border border-hairline px-4 py-2.5 text-sm font-semibold text-ink"
          >
            Open the handbook
          </Link>
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-semibold text-ink">How to use Academy</h2>
        <ol className="mt-4 grid gap-4 md:grid-cols-3">
          <li className="rounded-card border border-hairline p-5">
            <p className="text-sm font-semibold text-brand">1. Pick a level</p>
            <p className="mt-2 text-sm leading-6 text-ink-dim">
              Start at Level 1 if you are new. Use Level 2 or 3 if you already know the earlier skills.
            </p>
          </li>
          <li className="rounded-card border border-hairline p-5">
            <p className="text-sm font-semibold text-brand">2. Read the module</p>
            <p className="mt-2 text-sm leading-6 text-ink-dim">
              Each module opens one article with steps, checks, and the next article.
            </p>
          </li>
          <li className="rounded-card border border-hairline p-5">
            <p className="text-sm font-semibold text-brand">3. Practise</p>
            <p className="mt-2 text-sm leading-6 text-ink-dim">
              Academy explains the work. LessonCloud is where you create, present, and study.
            </p>
          </li>
        </ol>
      </section>

      <section>
        <h2 className="text-2xl font-semibold text-ink">Levels</h2>
        <p className="mt-2 max-w-2xl text-ink-dim">
          These labels are temporary. They are not awarded credentials.
        </p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {CERTIFICATION_LEVELS.map((level) => (
            <Link
              key={level.id}
              href={`/paths/${level.id}`}
              className="rounded-card border border-hairline p-5 hover:border-brand"
            >
              <p className="text-sm font-semibold text-brand">{displayLevelName(level)}</p>
              <p className="mt-2 text-sm leading-6 text-ink-dim">{level.summary}</p>
              <p className="mt-3 text-sm text-ink-faint">{level.audience}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="rounded-surface bg-surface p-6">
        <h2 className="text-xl font-semibold text-ink">Practise in LessonCloud</h2>
        <p className="mt-2 max-w-2xl text-ink-dim">
          Create, present, and study 3D lessons in the main app.
        </p>
        <a
          href={LESSONCLOUD_ORIGIN}
          className="mt-4 inline-block text-sm font-semibold text-brand"
        >
          Open LessonCloud →
        </a>
      </section>
    </div>
  );
}
