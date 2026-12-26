import Link from 'next/link';

import { CERTIFICATION_LEVELS, displayLevelName } from '@/lib/catalog';

export const metadata = { title: 'Docs' };

export default function DocsIndexPage() {
  return (
    <div className="space-y-10">
      <header className="max-w-3xl">
        <h1 className="font-serif text-4xl text-ink">Handbook</h1>
        <p className="mt-3 text-lg leading-8 text-ink-dim">
          Every article uses the same shape: what it is, what to do, and what to check.
          Then do the task in LessonCloud.
        </p>
      </header>

      <section className="rounded-surface bg-surface p-6">
        <h2 className="text-xl font-semibold text-ink">Start with the path that fits you</h2>
        <ul className="mt-4 space-y-2 text-ink-dim">
          <li>
            Teachers new to 3D: read{' '}
            <Link href="/docs/getting-started" className="font-semibold text-brand">
              Getting started
            </Link>
            , then{' '}
            <Link href="/docs/course-1-1" className="font-semibold text-brand">
              Course 1.1
            </Link>
            .
          </li>
          <li>
            Teachers who already make lessons: open the{' '}
            <Link href="/paths" className="font-semibold text-brand">
              learning path
            </Link>{' '}
            and pick Level 2 or Level 3.
          </li>
          <li>
            Learners: read{' '}
            <Link href="/docs/study-a-lesson" className="font-semibold text-brand">
              Study a lesson
            </Link>
            .
          </li>
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-semibold text-ink">Or jump to a level</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {CERTIFICATION_LEVELS.map((level) => (
            <Link
              key={level.id}
              href={`/docs/${level.id}`}
              className="rounded-card border border-hairline p-4 hover:border-brand"
            >
              <p className="font-semibold text-ink">{displayLevelName(level)}</p>
              <p className="mt-2 text-sm leading-6 text-ink-dim">{level.summary}</p>
            </Link>
          ))}
        </div>
      </section>

      <p className="text-sm text-ink-dim">
        Use the handbook contents to open any article. Teacher courses hold the Explorer
        lessons. Reference articles cover terms, troubleshooting, and level names.
      </p>
    </div>
  );
}
