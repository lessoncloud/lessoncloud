import { LevelMap } from '@/components/level-map';
import { Route } from 'lucide-react';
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
        <p className="eyebrow mb-3"><Route size={16}/> Teacher Academy</p>
        <h1 className="font-extrabold text-4xl text-ink">Learning path</h1>
        <p className="mt-3 text-lg leading-8 text-ink-dim">
          Choose a level to see its modules. These levels guide your practice and do not award credentials.
        </p>
        <p className="mt-3">
          <Link href="/docs/study-a-lesson" className="text-sm font-semibold text-brand">
            I have a lesson to study →
          </Link>
        </p>
      </header>
      <LevelMap/>
      <ol className="space-y-6">
        {CERTIFICATION_LEVELS.map((level) => (
          <li key={level.id} className="rounded-card border border-hairline p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-2xl font-semibold text-ink">{displayLevelName(level)}</h2>
              <span className="eyebrow">{modulesForLevel(level.id).length} modules</span>
            </div>
            <p className="mt-2 text-ink-dim">{level.summary}</p>
            <p className="mt-1 text-sm text-ink-faint">{level.audience}</p>
            <ol className="modules mt-4 divide-y divide-hairline">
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
