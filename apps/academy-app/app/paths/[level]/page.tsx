import { Route } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import {
  CERTIFICATION_LEVELS,
  LESSONCLOUD_ORIGIN,
  displayLevelName,
  docBySlug,
  levelById,
  modulesForLevel,
} from '@/lib/catalog';

export function generateStaticParams() {
  return CERTIFICATION_LEVELS.map((level) => ({ level: level.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ level: string }> }) {
  const { level: id } = await params;
  const level = levelById(id);
  return { title: level ? displayLevelName(level) : 'Level' };
}

export default async function LevelPage({ params }: { params: Promise<{ level: string }> }) {
  const { level: id } = await params;
  const level = levelById(id);
  if (!level) notFound();

  const modules = modulesForLevel(level.id);
  const guide = docBySlug(level.id);

  return (
    <div className="space-y-8">
      <header className="max-w-3xl">
        <p className="eyebrow"><Route size={16}/> Learning path · {modules.length} modules</p>
        <h1 className="mt-2 font-extrabold text-4xl text-ink">{displayLevelName(level)}</h1>
        <p className="mt-3 text-lg leading-8 text-ink-dim">{level.summary}</p>
        <p className="mt-2 text-sm text-ink-faint">{level.audience}</p>
        <p className="mt-2 text-sm text-ink-faint">
          {level.name
            ? 'Draft course name. This label is not a live credential.'
            : 'Official certification name pending. This label is not a credential.'}
        </p>
        {guide ? (
          <p className="mt-4">
            <Link href={`/docs/${guide.slug}`} className="text-sm font-semibold text-brand">
              Read the {displayLevelName(level)} guide →
            </Link>
          </p>
        ) : null}
      </header>
      <ol className="grid gap-4 md:grid-cols-2">
        {modules.map((module, index) => {
          const article = docBySlug(module.docSlug);
          return (
            <li key={module.id} className="rounded-card border border-hairline p-5">
              <p className="eyebrow">Module {index + 1}</p>
              <h2 className="mt-1 text-xl font-semibold text-ink">{module.title}</h2>
              <p className="mt-2 text-ink-dim">{module.summary}</p>
              <div className="mt-4 flex flex-wrap gap-4">
                <Link
                  href={`/docs/${module.docSlug}`}
                  className="text-sm font-semibold text-brand"
                >
                  Read the article →
                </Link>
                {article?.practicePath ? (
                  <a
                    href={`${LESSONCLOUD_ORIGIN}${article.practicePath}`}
                    className="text-sm font-semibold text-brand"
                  >
                    {article.practiceLabel ?? 'Practise in LessonCloud'} →
                  </a>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      <Link href="/paths" className="inline-block text-sm font-semibold text-brand">
        ← All levels
      </Link>
    </div>
  );
}
