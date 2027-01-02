'use client';
import { experienceGalleryPath } from '../lib/studio-paths';
import Link from 'next/link';
import ModelCard from '../app/learn/discover/model-card';
import { subject } from '../lib/model-subjects';
import { MaterialFileBrowser } from './material-file-browser';
import { useMaterialFolders } from './material-folders';
import { useListQuery } from '../lib/use-list-query';
import { lessonFilter, matchesLessonFilter } from '../lib/list-query';
import { useLearningProfile } from '../lib/learning-profile';
import { ArrowUpRight, Search, BookOpen } from 'lucide-react';
import { LessonCover, type LessonVisualKind } from './lesson-cover';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { apiFetch } from '../lib/api';
import { LearningLayout, Panel, control, action, ListLoading } from './learning-ui';
import { ActionProblem, LoadProblem } from './ui/problem';
interface Listing {
  legacyLessons?: { id: string; title: string }[];
  plans: {
    id: string;
    title: string;
    revision: number;
    preview?: {
      kind: LessonVisualKind;
      durationMinutes: number;
      sectionCount: number;
      componentCount: number;
      summary: string;
    };
    releases: { id: string; revision: number; visibility?: string; reviewed: boolean }[];
  }[];
  shared: {
    id: string;
    tenantId: string;
    title: string;
    preview?: { kind: LessonVisualKind; summary: string };
    completed: number;
    total: number;
    durationMinutes: number;
  }[];
}
export function LessonHome() {
  const folders = useMaterialFolders();
  const profile = useLearningProfile();
  const teacher = profile?.persona === 'teacher';
  const { params, update } = useListQuery();
  const search = params.get('q') ?? '';
  const filter = lessonFilter(params.get('filter'));
  const router = useRouter(),
    [importId, setImportId] = useState(''),
    [busy, setBusy] = useState(''),
    [error, setError] = useState('');
  const q = useQuery({
    queryKey: ['lesson-plans'],
    queryFn: () => apiFetch<Listing>('/learning/lesson-plans'),
  });
  useEffect(() => {
    localStorage.setItem('void-workspace-mode', 'learning');
    window.dispatchEvent(new Event('void-workspace-mode'));
  }, []);
  const plans =
    q.data?.plans.filter(
      (p) => matchesLessonFilter(p, search, filter) && folders.matches(p.id, 'lesson'),
    ) ?? [];
  const shared =
    (folders.selected.length && filter !== 'shared') || filter === 'drafts' || filter === 'published'
      ? []
      : (q.data?.shared.filter((s) =>
          s.title.toLowerCase().includes(search.trim().toLowerCase()),
        ) ?? []);
  const count = plans.length + shared.length;
  const filterControl = (
    <label className="lesson-shelf-filter">
      <span className="sr-only">Show lessons</span>
      <select
        value={filter}
        onChange={(e) =>
          update({ filter: e.target.value === 'all' ? null : e.target.value, page: null })
        }
      >
        <option value="all">All lessons</option>
        <option value="drafts">Drafts</option>
        <option value="published">Published</option>
        <option value="shared">Shared with me</option>
      </select>
    </label>
  );
  return (
    <LearningLayout
      title={filter === 'drafts' ? 'Drafts' : filter === 'shared' ? 'Shared with me' : 'My lessons'}
      description={
        filter === 'shared'
          ? 'Lessons others have shared with you.'
          : filter === 'drafts'
          ? 'Pick up where you left off.'
          : teacher
          ? 'Prepare, review and share lessons for your learners.'
          : 'Create a lesson around an asset or an idea. Study it and keep what you learn.'
      }
    >
      {error && <ActionProblem message={error} />}
      {filter !== 'shared' && (
        <MaterialFileBrowser
          initialKind="lesson"
          publication={filter === 'drafts' || filter === 'published' ? filter : 'all'}
          extraFilters={filterControl}
        />
      )}
      {q.error && (
        <LoadProblem title="Your lessons didn’t load" error={q.error} retry={() => void q.refetch()} pending={q.isFetching} />
      )}
      {filter === 'shared' && (
        <>
          {' '}
          <div className="lesson-shelf-controls">
            <label className="lesson-shelf-search">
              <Search size={17} />
              <span className="sr-only">Find a lesson</span>
              <input
                className={control}
                value={search}
                onChange={(e) => update({ q: e.target.value })}
                placeholder="Search your lessons"
              />
            </label>
            <label className="lesson-shelf-filter">
              <span>Show</span>
              <select
                className={control}
                value={filter}
                onChange={(e) =>
                  update({ filter: e.target.value === 'all' ? null : e.target.value })
                }
              >
                <option value="all">All lessons</option>
                <option value="drafts">Drafts</option>
                <option value="published">Published</option>
                <option value="shared">Shared with me</option>
              </select>
            </label>
          </div>
        </>
      )}
      {q.isPending && <ListLoading label="Loading your lessons…" />}
      {filter === 'shared' && q.data && !q.error && (
        <p className="learning-results-count" role="status" aria-atomic="true">
          {count} {count === 1 ? 'lesson' : 'lessons'}
          {search.trim()
            ? ` matching “${search.trim()}”`
            : ` in ${filter === 'shared' ? 'Shared with me' : filter}`}
        </p>
      )}
      {shared.length > 0 && (
        <section className="space-y-3">
          {filter !== 'shared' && <h2 className="text-xl font-semibold">
            {teacher ? 'Shared teaching materials' : 'Continue learning'}
          </h2>}
          <div className="learning-lesson-grid">
            {shared.map((s) => (
              <Link
                className="learning-lesson-card"
                key={s.id}
                href={`/workspace/lessons/${s.id}?tenant=${s.tenantId}`}
              >
                <LessonCover kind={s.preview?.kind} title={s.title} lessonId={s.id} />
                <div className="learning-lesson-card-copy">
                  <span className="font-semibold">{s.title}</span>
                  <span className="text-sm text-ink-dim">
                    {teacher
                      ? 'Lesson resource'
                      : s.completed === s.total
                        ? 'Recap ready'
                        : `${s.completed}/${s.total} sections`}{' '}
                    · {s.durationMinutes} min
                  </span>
                  {!teacher && (
                    <progress
                      aria-label={`${s.title} completion`}
                      value={s.completed}
                      max={s.total}
                    />
                  )}
                  <span className="learning-card-action">
                    {teacher ? 'Open material' : 'Continue learning'} <ArrowUpRight size={16} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
      {filter === 'shared' && q.data && !q.error && count === 0 && (
        <Panel>
          <BookOpen size={24} aria-hidden="true" />
          <h3 className="font-semibold">
            {filter === 'shared' && !search.trim()
              ? 'No lessons have been shared with you yet'
              : 'No lessons match this view'}
          </h3>
          <p className="text-ink-dim">
            {filter === 'shared' && !search.trim()
              ? 'Lessons shared with you will appear here, or explore public lessons.'
              : 'Try another search or clear it to see all shared lessons.'}
          </p>
          <div className="learning-inline-actions">
            {search.trim() ? (
              <button type="button" className={action} onClick={() => update({ q: null, page: null })}>
                Clear search
              </button>
            ) : (
              <Link href="/workspace/discover" className={action}>Discover lessons</Link>
            )}
          </div>
        </Panel>
      )}
      {!!q.data?.legacyLessons?.length && (
        <details className="lesson-options">
          <summary>Import a saved lesson</summary>
          <p className="mt-3 text-sm text-ink-dim">
            Bring an existing lesson into this workspace as a new draft. Its original records stay
            saved.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <select
              className={control}
              aria-label="Saved lesson to import"
              value={importId}
              onChange={(e) => setImportId(e.target.value)}
            >
              <option value="">Choose a saved lesson</option>
              {q.data.legacyLessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
            <button
              className={action}
              disabled={!importId || !!busy}
              onClick={() => {
                setBusy(importId);
                setError('');
                void apiFetch<{ plan: { id: string } }>(
                  `/learning/lesson-plans/from-lesson/${importId}`,
                  { method: 'POST' },
                )
                  .then((r) => router.push(`/workspace/drafts/${r.plan.id}`))
                  .catch((e) => {
                    setError(e.message);
                    setBusy('');
                  });
              }}
            >
              {busy === importId ? 'Importing…' : 'Import as a draft'}
            </button>
          </div>
        </details>
      )}
      <FeaturedExperiences />
    </LearningLayout>
  );
}

function FeaturedExperiences() {
  const catalog = useQuery({
    queryKey: ['featured-mss-models'],
    queryFn: () =>
      apiFetch<{ items: { uid: string; title: string; count: number }[] }>(
        '/learning/model-picker/mss',
      ),
    staleTime: 300_000,
    select: ({ items }) => {
      const annotated = items.filter((item) => item.count > 0);
      const topics = new Set<string>();
      const featured = annotated.filter((item) => {
        const topic = subject(item.title);
        if (topics.has(topic) || topic === 'Other') return false;
        topics.add(topic);
        return true;
      });
      return [...new Set([...featured, ...annotated, ...items])].slice(0, 4);
    },
  });
  return (
    <section className="learning-examples" aria-label="3D Experiences">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>Explore 3D Experiences</h2>
        <Link
          href={experienceGalleryPath}
          className="inline-flex items-center gap-1 text-sm font-semibold text-brand"
        >
          View all <ArrowUpRight size={16} />
        </Link>
      </div>
      {catalog.isLoading ? (
        <div className="learning-lesson-grid" role="status" aria-label="Loading 3D Experiences">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="aspect-video rounded-2xl bg-slate-100 motion-safe:animate-pulse"
            />
          ))}
        </div>
      ) : catalog.isError ? (
        <p className="mt-4 text-sm">
          Couldn’t load 3D Experiences.{' '}
          <button className="text-brand underline" onClick={() => void catalog.refetch()}>
            Retry
          </button>
        </p>
      ) : catalog.data?.length ? (
        <div className="learning-lesson-grid">
          {catalog.data.map((model) => (
            <ModelCard key={model.uid} {...model} topic={subject(model.title)} />
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm">No 3D Experiences available yet.</p>
      )}
    </section>
  );
}
