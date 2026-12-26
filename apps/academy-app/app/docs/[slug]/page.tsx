import { BookOpen, List } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { DocBlocks, headingId } from '@/components/doc-blocks';
import { ACADEMY_DOCS, LESSONCLOUD_ORIGIN, docBySlug, docNeighbors } from '@/lib/catalog';

export function generateStaticParams() {
  return ACADEMY_DOCS.map((doc) => ({ slug: doc.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const doc = docBySlug(slug);
  return { title: doc?.title ?? 'Docs' };
}

export default async function DocPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const doc = docBySlug(slug);
  if (!doc) notFound();

  const related = doc.related
    .map((relatedSlug) => docBySlug(relatedSlug))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const { previous, next } = docNeighbors(doc.slug);

  return (
    <article className="w-full min-w-0 max-w-3xl space-y-8">
      <header>
        <p className="eyebrow"><BookOpen size={16}/>{doc.group}</p>
        <h1 className="mt-2 font-extrabold text-4xl text-ink">{doc.title}</h1>
        <p className="mt-3 text-lg leading-8 text-ink-dim">{doc.summary}</p>
        <p className="mt-2 text-sm text-ink-faint">For {doc.audience}</p>
        <p className="mt-3 text-sm leading-6 text-ink-dim">
          Read the sections in order. Use Check this before you move on. Practice happens in LessonCloud.
        </p>
      </header>

      <nav aria-label="On this page" className="rounded-card bg-surface p-5">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink"><List size={16}/> On this page</p>
        <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-dim">
          {doc.sections.map((section) => (
            <li key={section.heading}>
              <a href={`#${headingId(section.heading)}`} className="hover:text-ink">
                {section.heading}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {doc.sections.map((section) => (
        <section key={section.heading} id={headingId(section.heading)} className="scroll-mt-24">
          <h2 className="text-xl font-semibold text-ink">{section.heading}</h2>
          <div className="mt-3">
            <DocBlocks blocks={section.blocks} />
          </div>
        </section>
      ))}

      {doc.practicePath ? (
        <section className="rounded-surface bg-surface p-5">
          <h2 className="text-lg font-semibold text-ink">Practise in LessonCloud</h2>
          <p className="mt-2 text-ink-dim">Read here. Do the task in LessonCloud.</p>
          <a
            href={`${LESSONCLOUD_ORIGIN}${doc.practicePath}`}
            className="mt-4 inline-block text-sm font-semibold text-brand"
          >
            {doc.practiceLabel ?? 'Open LessonCloud'} →
          </a>
        </section>
      ) : null}

      {related.length > 0 ? (
        <section>
          <h2 className="text-lg font-semibold text-ink">Related</h2>
          <ul className="mt-3 space-y-2">
            {related.map((item) => (
              <li key={item.slug}>
                <Link href={`/docs/${item.slug}`} className="text-sm font-semibold text-brand">
                  {item.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <nav aria-label="Article order" className="flex flex-wrap justify-between gap-4 border-t border-hairline pt-6">
        {previous ? (
          <Link href={`/docs/${previous.slug}`} className="text-sm font-semibold text-brand">
            ← {previous.title}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={`/docs/${next.slug}`} className="text-sm font-semibold text-brand">
            {next.title} →
          </Link>
        ) : (
          <Link href="/docs" className="text-sm font-semibold text-brand">
            Handbook home →
          </Link>
        )}
      </nav>
    </article>
  );
}
