import Link from 'next/link';

import { CERTIFICATION_LEVELS, displayLevelName } from '@/lib/catalog';

export const metadata = { title: 'Docs' };

export default function DocsIndexPage() {
  return (
    <div className="space-y-10">
      <header className="max-w-3xl">
        <h1 className="font-serif text-4xl text-ink">Handbook</h1>
        <p className="mt-3 text-lg leading-8 text-ink-dim">
          Read a short article, then do the same task in LessonCloud. Official certification
          names are still pending.
        </p>
      </header>

      <section className="rounded-surface bg-surface p-6">
        <h2 className="text-xl font-semibold text-ink">Start in three steps</h2>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-ink-dim">
          <li>
            Read{' '}
            <Link href="/docs/getting-started" className="font-semibold text-brand">
              Getting started
            </Link>
            .
          </li>
          <li>
            Open the{' '}
            <Link href="/paths" className="font-semibold text-brand">
              learning path
            </Link>{' '}
            and pick a level.
          </li>
          <li>Follow each module, then practise in LessonCloud.</li>
        </ol>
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
        Use the handbook contents to open any article. Reference articles cover terms,
        troubleshooting, and pending certification names.
      </p>
    </div>
  );
}
