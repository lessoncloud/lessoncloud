import Link from 'next/link';

import {
  CERTIFICATION_LEVELS,
  displayLevelName,
  modulesForLevel,
} from '@/lib/catalog';

export const metadata = { title: 'Learning path' };

export default function PathsPage() {
  return (
    <div className="space-y-8">
      <header className="max-w-3xl">
        <h1 className="font-serif text-4xl text-ink">Learning path</h1>
        <p className="mt-3 text-lg leading-8 text-ink-dim">
          Pick the level that matches what you can already do. Level 1 is Explorer.
          Level 2 and Level 3 names will replace those labels when they are confirmed.
          Learners can skip the levels and open Study a lesson.
        </p>
        <p className="mt-3">
          <Link href="/docs/study-a-lesson" className="text-sm font-semibold text-brand">
            I have a lesson to study →
          </Link>
        </p>
      </header>
      <ol className="space-y-4">
        {CERTIFICATION_LEVELS.map((level) => (
          <li key={level.id} className="rounded-card border border-hairline p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-2xl font-semibold text-ink">{displayLevelName(level)}</h2>
              <span className="text-sm text-ink-faint">
                {level.name ? 'Draft course name' : 'Name pending'}
              </span>
            </div>
            <p className="mt-2 text-ink-dim">{level.summary}</p>
            <p className="mt-1 text-sm text-ink-faint">{level.audience}</p>
            <ol className="mt-4 space-y-2">
              {modulesForLevel(level.id).map((module, index) => (
                <li key={module.id}>
                  <Link
                    href={`/docs/${module.docSlug}`}
                    className="text-sm font-semibold text-brand"
                  >
                    {index + 1}. {module.title}
                  </Link>
                  <p className="text-sm text-ink-dim">{module.summary}</p>
                </li>
              ))}
            </ol>
            <div className="mt-5 flex flex-wrap gap-4">
              <Link
                href={`/paths/${level.id}`}
                className="text-sm font-semibold text-brand"
              >
                Open {displayLevelName(level)} →
              </Link>
              <Link href={`/docs/${level.id}`} className="text-sm font-semibold text-brand">
                Read the {displayLevelName(level)} guide →
              </Link>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
