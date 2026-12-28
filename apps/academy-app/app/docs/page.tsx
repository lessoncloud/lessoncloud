import Link from 'next/link';

import { BookOpen } from 'lucide-react';
import { LevelMap } from '@/components/level-map';

export const metadata = { title: 'Docs' };

export default function DocsIndexPage() {
  return (
    <div className="space-y-10">
      <header className="max-w-3xl">
        <p className="eyebrow mb-3"><BookOpen size={16}/> Academy resources</p>
        <h1 className="font-extrabold text-4xl text-ink">Handbook</h1>
        <p className="mt-3 text-lg leading-8 text-ink-dim">
          Follow a guide, try the steps in LessonCloud, then check your work.
        </p>
      </header>

      <section className="rounded-surface bg-surface p-6">
        <h2 className="text-xl font-semibold text-ink">Start with the path that fits you</h2>
        <ul className="mt-4 space-y-2 text-ink-dim">
          <li>
            Educators new to 3D: read{' '}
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
            Educators who already make lessons: open the{' '}
            <Link href="/paths" className="font-semibold text-brand">
              learning path
            </Link>{' '}
            and pick Level 2 or Level 3.
          </li>
          <li>
            College and university faculty can <Link href="/docs/higher-education" className="font-semibold text-brand">plan a lecture, lab or seminar</Link>.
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
        <div className="mt-4"><LevelMap guides /></div>
      </section>

      <p className="text-sm text-ink-dim">
        Use the handbook contents to open any article. Teacher courses hold the Explorer
        lessons. Reference articles cover terms, troubleshooting, and level names.
      </p>
    </div>
  );
}
