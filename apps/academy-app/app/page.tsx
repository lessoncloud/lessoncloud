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
          Read a short article, then do the same task in LessonCloud. Teachers start at
          Level 1 Explorer. Learners open a shared lesson and study it.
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
        <h2 className="text-2xl font-semibold text-ink">Choose where to start</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <Link href="/docs/level-1" className="rounded-card border border-hairline p-5 hover:border-brand">
            <p className="text-sm font-semibold text-brand">I teach, and 3D is new</p>
            <p className="mt-2 text-sm leading-6 text-ink-dim">
              Start at Level 1 Explorer. Read Course 1.1, then 1.2, then 1.3.
            </p>
          </Link>
          <Link href="/paths/level-2" className="rounded-card border border-hairline p-5 hover:border-brand">
            <p className="text-sm font-semibold text-brand">I already make lessons</p>
            <p className="mt-2 text-sm leading-6 text-ink-dim">
              Use Level 2 for models and presenting, or Level 3 for sources and review.
            </p>
          </Link>
          <Link href="/docs/study-a-lesson" className="rounded-card border border-hairline p-5 hover:border-brand">
            <p className="text-sm font-semibold text-brand">I have a lesson to study</p>
            <p className="mt-2 text-sm leading-6 text-ink-dim">
              Open Study a lesson. Use a link or a lesson code from your teacher.
            </p>
          </Link>
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-semibold text-ink">Levels</h2>
        <p className="mt-2 max-w-2xl text-ink-dim">
          Explorer is the draft Level 1 name. These labels are not awarded credentials.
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
