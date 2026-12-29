'use client';
import { Suspense, use, useState } from 'react';
import { usePublicLessons } from '../../../lib/use-public-lessons';
import { LessonCover } from '../../../components/lesson-cover';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  BookOpen,
  Box,
  Clock3,
  ArrowRight,
  Search,
  X,
  ArrowDownWideNarrow,
  SearchX,
  ChevronDown,
  FlaskConical,
  Play,
} from 'lucide-react';
import { subject, subjects } from '../../../lib/model-subjects';
import ModelCard from './model-card';
import { ExperienceScene } from './experience-scene';
import { MyScenes } from './my-scenes';
import { SceneThumb } from '../../../components/scene-thumb';
import type { PublicSimulation } from '../../../server/api/lib/public-simulations';
import { CardsSkeleton } from '@/components/skeletons';
import { Skeleton } from '@/components/ui/feedback';

export type Item = {
  uid: string;
  title: string;
  count: number;
  byline?: string;
  summary?: string;
  minutes?: number;
};
export type Models = { items: Item[]; failed: boolean };
const NONE: Models = { items: [], failed: false };
const base = '/learn/discover';
const batch = 12;

function useGalleryControls() {
  const [q, search] = useState(''),
    [topic, filter] = useState('All'),
    [sort, order] = useState('Recent'),
    [limit, show] = useState(batch);
  return { q, search, topic, filter, sort, order, limit, show };
}

export default function Gallery({
  models,
  simulations,
  experiences = false,
}: {
  models: Promise<Models>;
  simulations: Promise<PublicSimulation[]>;
  experiences?: boolean;
}) {
  const lessons = useSearchParams().get('tab') === 'lessons' && !experiences;
  const modelControls = useGalleryControls();
  const lessonControls = useGalleryControls();
  const { q, search, show } = lessons ? lessonControls : modelControls;
  const kind = lessons ? 'lessons' : experiences ? 'experiences' : 'models';
  return (
    <>
      <section className="relative isolate overflow-hidden border-b border-hairline bg-gradient-to-br from-[#e8efff] via-[#f4f5ff] to-[#eeeaff] px-5 py-10 text-center sm:py-14">
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 hidden size-full md:block"
          viewBox="0 0 1400 280"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          {[0, 1].map((i) => (
            <g key={i} transform={i ? 'translate(1400 280) rotate(180)' : ''}>
              <g transform="rotate(-30 80 140)" stroke="#5265dc" strokeOpacity=".17">
                <ellipse cx="80" cy="140" rx="278" ry="84" />
                <ellipse cx="80" cy="140" rx="346" ry="125" />
                <ellipse cx="80" cy="140" rx="410" ry="173" />
                <circle cx="358" cy="140" r="9" fill={i ? '#ff954e' : '#5368ed'} />
                <circle cx="80" cy="265" r="5" fill={i ? '#5368ed' : '#ff954e'} />
              </g>
            </g>
          ))}
        </svg>
        {!lessons && <ExperienceScene />}
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          {experiences ? 'Experience Gallery' : lessons ? 'Explore lessons' : 'Explore 3D models'}
        </h1>
        <p className="mx-auto mt-3 max-w-lg text-sm text-ink-dim sm:text-[16px]">
          {lessons
            ? 'Discover lessons shared by teachers and independent authors.'
            : 'Rotate a model, zoom in, and follow markers to explore its parts.'}
        </p>
        <div
          role="search"
          className="mx-auto mt-6 flex max-w-2xl items-center gap-3 rounded-2xl border border-indigo-100 bg-white px-5 shadow-md shadow-indigo-900/5 focus-within:ring-2 focus-within:ring-brand"
        >
          <Search className="shrink-0 text-brand" size={22} />
          <input
            id="explore-search"
            maxLength={lessons ? 100 : undefined}
            type="search"
            aria-label={`Search ${kind}`}
            value={q}
            onChange={(e) => {
              search(e.target.value);
              show(batch);
            }}
            className="h-14 min-w-0 flex-1 bg-transparent text-[16px] text-ink focus:![outline:none] focus:![box-shadow:none] [&::-webkit-search-cancel-button]:hidden"
            placeholder={lessons ? 'Search lessons' : `Search ${kind} or topics`}
          />
          {q && (
            <button
              className="grid size-10 place-items-center"
              aria-label="Clear search"
              onClick={() => {
                document.querySelector<HTMLInputElement>('#explore-search')?.focus();
                search('');
                show(batch);
              }}
            >
              <X size={20} />
            </button>
          )}
        </div>
      </section>
      <div className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
        {experiences && <MyScenes query={q} />}
        {!experiences && (
          <nav aria-label="Explore content" className="flex gap-7 border-b border-hairline">
            {[false, true].map((isLesson) => (
              <button
                type="button"
                key={String(isLesson)}
                onClick={() => {
                  if (isLesson !== lessons)
                    window.history.pushState(null, '', isLesson ? base + '?tab=lessons' : base);
                }}
                aria-current={lessons === isLesson ? 'page' : undefined}
                className={`flex items-center gap-2 border-b-2 py-5 text-sm font-semibold ${lessons === isLesson ? 'border-brand text-brand' : 'border-transparent text-ink-dim hover:text-brand'}`}
              >
                {isLesson ? <BookOpen size={18} /> : <Box size={18} />}
                {isLesson ? 'Lesson' : '3D models'}
              </button>
            ))}
          </nav>
        )}
        {/* Only the cards wait for the server; the search and tabs above are ready straight away. */}
        <Suspense fallback={<CatalogLoading kind={kind} />}>
          {!lessons && <PublicSimulations simulations={simulations} query={q} />}
          <Results lessons={lessons} kind={kind} models={models} controls={lessons ? lessonControls : modelControls} />
        </Suspense>
      </div>
    </>
  );
}

const grid = 'grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

function CatalogLoading({ kind }: { kind: string }) {
  return (
    <>
      <div aria-hidden className="mb-7 mt-6 flex flex-wrap gap-2">
        {['w-14', 'w-20', 'w-24', 'w-20', 'w-36', 'w-28'].map((width, i) => (
          <Skeleton key={i} className={`h-[38px] rounded-full ${width}`} />
        ))}
      </div>
      <CardsSkeleton label={`Loading ${kind}…`} count={8} grid={grid} />
    </>
  );
}

/** Simulations teachers listed for everyone. Nothing shows until there is one. */
function PublicSimulations({ simulations, query }: { simulations: Promise<PublicSimulation[]>; query: string }) {
  const [all, setAll] = useState(false);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = use(simulations).filter((s) =>
    words.every((word) => `${s.title} ${s.author} simulation`.toLowerCase().includes(word)),
  );
  if (!found.length) return null;
  return (
    <section aria-labelledby="public-simulations-title" className="border-b border-hairline py-8">
      <h2 id="public-simulations-title" className="text-xl font-semibold">
        Simulations by teachers
      </h2>
      <p className="mb-4 text-sm text-ink-dim">Open one and move its controls to see what changes.</p>
      <ul className={grid}>
        {(all ? found : found.slice(0, 4)).map((s) => (
          <li key={s.id} className="min-w-0">
            <Link
              href={`/learn/models/${encodeURIComponent(s.code)}`}
              className="group flex h-full flex-col overflow-hidden rounded-2xl border border-hairline bg-white shadow-sm transition motion-safe:hover:-translate-y-1 hover:border-indigo-300 hover:shadow-lg"
            >
              <span className="grid aspect-video place-items-center overflow-hidden bg-gradient-to-br from-[#e8efff] to-[#eeeaff] text-brand">
                <SceneThumb sceneId={s.id} className="size-full object-cover" fallback={<FlaskConical size={36} />} />
              </span>
              <span className="flex flex-1 flex-col gap-1 p-4">
                <strong className="line-clamp-2 font-semibold leading-snug">{s.title}</strong>
                <span className="mt-auto flex items-center justify-between gap-3 pt-1 text-sm text-ink-dim">
                  <span className="truncate">{s.author}</span>
                  <span className="flex shrink-0 items-center gap-1.5 font-semibold text-brand">
                    <Play size={15} /> Open
                  </span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {!all && found.length > 4 && (
        <button type="button" className="mt-5 text-sm font-semibold text-brand" onClick={() => setAll(true)}>
          Show all {found.length}
        </button>
      )}
    </section>
  );
}

/** Topics, sorting and cards: everything that needs the catalogue. */
function Results({
  lessons,
  kind,
  models,
  controls,
}: {
  lessons: boolean;
  kind: string;
  models: Promise<Models>;
  controls: ReturnType<typeof useGalleryControls>;
}) {
  const { q, search, topic, filter, sort, order, limit, show } = controls;
  const router = useRouter();
  const catalog = lessons ? NONE : use(models);
  const lessonQuery = usePublicLessons(lessons ? q : '', lessons);
  const items: Item[] = lessons
    ? (lessonQuery.data?.lessons ?? []).map((l) => ({
        uid: l.id,
        title: l.title,
        summary: l.summary,
        byline: [l.audience, l.authorLabel].filter(Boolean).join(' · '),
        minutes: l.durationMinutes,
        count: 0,
      }))
    : catalog.items;
  const failed = lessons ? lessonQuery.isError && !lessonQuery.data : catalog.failed;
  const query = q.trim().toLowerCase();
  const results = lessons
    ? [...items]
    : items.filter(
        (item) =>
          (topic === 'All' || topic === subject(item.title)) &&
          query
            .split(/\s+/)
            .every((word) => (item.title + ' ' + subject(item.title)).toLowerCase().includes(word)),
      );
  if (sort === 'Title') results.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === 'Markers') results.sort((a, b) => b.count - a.count);
  function reset() {
    search('');
    filter('All');
    order('Recent');
    show(batch);
  }
  return (
    <>
        {!lessons && !failed && (
          <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Topics">
            {['All', ...subjects.map(([name]) => name), 'Other']
              .filter((name) => name === 'All' || items.some((i) => subject(i.title) === name))
              .map((name) => (
                <button
                  key={name}
                  aria-pressed={topic === name}
                  onClick={() => {
                    filter(name);
                    show(batch);
                  }}
                  className={`rounded-full border px-4 py-2 text-sm font-medium transition ${topic === name ? 'border-brand bg-brand text-white' : 'border-hairline bg-white hover:border-brand'}`}
                >
                  {name}
                </button>
              ))}
          </div>
        )}
        {lessons && lessonQuery.searching ? (
          <div className="mt-7">
            <CardsSkeleton label="Loading lessons…" count={8} grid={grid} />
          </div>
        ) : failed ? (
          <div role="alert" className="py-16 text-center">
            <p className="mb-4">We couldn’t load {kind}.</p>
            {lessons && (
              <Link href="/learn/join" className="mr-5 inline-block py-3 text-brand">
                Join with a lesson code
              </Link>
            )}
            <button
              className="font-semibold text-brand"
              onClick={() => (lessons ? void lessonQuery.refetch() : router.refresh())}
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            <div className="my-5 flex flex-wrap items-center justify-between gap-3">
              <h2 aria-live="polite" aria-atomic="true" className="font-semibold">
                {lessons && results.length === 50 ? 'First ' : ''}
                {results.length} {results.length === 1 ? kind.slice(0, -1) : kind}
              </h2>
              <label className="flex items-center gap-2 text-sm text-ink-dim">
                <ArrowDownWideNarrow size={17} />
                <select
                  aria-label="Sort by"
                  className="bg-transparent py-2 font-medium text-ink"
                  value={sort}
                  onChange={(e) => {
                    order(e.target.value);
                    show(batch);
                  }}
                >
                  <option value="Recent">Newest first</option>
                  <option value="Title">Name A–Z</option>
                  {!lessons && <option value="Markers">Most markers</option>}
                </select>
              </label>
            </div>
            {!results.length && (
              <div className="rounded-2xl border border-hairline bg-white px-4 py-14 text-center">
                <SearchX className="mx-auto mb-4 text-brand" size={32} />
                <p className="font-semibold">
                  {query || topic !== 'All'
                    ? `No ${kind} match your search`
                    : `No ${kind} available yet`}
                </p>
                {lessons && !query && !items.length && (
                  <Link href="/learn/join" className="mt-3 inline-block text-brand">
                    Join with a lesson code
                  </Link>
                )}
                {(query || topic !== 'All') && (
                  <button className="mt-3 text-brand" onClick={reset}>
                    Clear search and filters
                  </button>
                )}
              </div>
            )}
            <ul className={grid}>
              {results.slice(0, limit).map((item) => (
                <li key={item.uid} className="min-w-0">
                  {lessons ? (
                    <Link
                      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-hairline bg-white shadow-sm transition motion-safe:hover:-translate-y-1 hover:border-indigo-300 hover:shadow-lg"
                      href={`/learn/lessons/${item.uid}`}
                    >
                      <LessonCover title={item.title} lessonId={item.uid} />
                      <div className="flex flex-1 flex-col gap-2 break-words p-4">
                        {item.byline && (
                          <p className="line-clamp-2 text-xs font-semibold text-brand">
                            {item.byline}
                          </p>
                        )}
                        <h3 className="font-semibold leading-snug">{item.title}</h3>
                        <p className="mb-2 line-clamp-3 text-sm leading-relaxed text-ink-dim">
                          {item.summary}
                        </p>
                        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="flex items-center gap-1.5 text-ink-dim">
                            <Clock3 size={15} />
                            {item.minutes} min
                          </span>
                          <span className="flex items-center gap-1.5 font-semibold text-brand">
                            Open lesson <ArrowRight size={16} />
                          </span>
                        </div>
                      </div>
                    </Link>
                  ) : (
                    <ModelCard {...item} topic={subject(item.title)} />
                  )}
                </li>
              ))}
            </ul>
            {limit < results.length && (
              <button
                className="mx-auto mt-8 flex items-center gap-2 rounded-xl border border-hairline bg-white px-6 py-3 font-semibold text-brand hover:border-brand"
                onClick={() => show(limit + batch)}
              >
                Show more {kind}
                <ChevronDown size={18} />
              </button>
            )}
          </>
        )}
    </>
  );
}
