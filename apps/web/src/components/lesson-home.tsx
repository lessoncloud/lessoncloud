'use client';
import Link from 'next/link';
import { MaterialFileBrowser } from './material-file-browser';
import { MaterialFolders, FileFolders, useMaterialFolders } from './material-folders';
import { useListQuery } from '../lib/use-list-query';
import { lessonFilter, matchesLessonFilter } from '../lib/list-query';
import { useLearningProfile } from '../lib/learning-profile';
import { Clock3, ArrowUpRight, Sparkles, Search, BookOpen } from 'lucide-react';
import { LessonCover, type LessonVisualKind } from './lesson-cover';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { apiFetch } from '../lib/api';
import { LearningLayout, Panel, Notice, control, action, ListLoading } from './learning-ui';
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
  const teacher = profile.data?.persona === 'teacher';
  const { params, update } = useListQuery();
  const search = params.get('q') ?? '';
  const filter = lessonFilter(params.get('filter'));
  const router = useRouter(),
    [importId, setImportId] = useState(''),
    [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [ready, setReady] = useState(false);
  const q = useQuery({
    queryKey: ['lesson-plans'],
    queryFn: () => apiFetch<Listing>('/learning/lesson-plans'),
  });
  useEffect(() => {
    localStorage.setItem('void-workspace-mode', 'learning');
    window.dispatchEvent(new Event('void-workspace-mode'));
    setReady(true);
  }, []);
  const plans =
    q.data?.plans.filter(
      (p) => matchesLessonFilter(p, search, filter) && folders.matches(p.id, 'lesson'),
    ) ?? [];
  const shared =
    folders.selected.length || filter === 'drafts' || filter === 'published'
      ? []
      : (q.data?.shared.filter((s) =>
          s.title.toLowerCase().includes(search.trim().toLowerCase()),
        ) ?? []);
  const count = plans.length + shared.length;
  const clearFilters = () => update({ q: null, filter: null, folders: null });
  async function example(key: string) {
    setBusy(key);
    setError('');
    try {
      const r = await apiFetch<{ plan: { id: string } }>(`/learning/lesson-plans/examples/${key}`, {
        method: 'POST',
      });
      router.push(`/console/learn/drafts/${r.plan.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy('');
    }
  }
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
      title={teacher ? 'Teaching materials' : 'My lessons'}
      description={
        teacher
          ? 'Prepare, review and share lessons for your learners.'
          : 'Create a lesson around an asset or an idea. Study it and keep what you learn.'
      }
    >
      <div className="lesson-shelf-heading">
        <div className="learning-inline-actions">
          {!q.isPending && (
            <Link
              className="learning-primary"
              href={`/console/learn/agent?intent=lesson${folders.selected.length ? `&folders=${folders.selected.join(',')}` : ''}`}
            >
              <Sparkles size={16} />
              Create lesson
            </Link>
          )}
          <Link className="learning-text-link" href="/console/learn/join">
            Open a lesson code <ArrowUpRight size={15} />
          </Link>
        </div>
      </div>
      {error && <Notice error>{error}</Notice>}
      {filter !== 'shared' && (
        <MaterialFileBrowser
          initialKind="lesson"
          publication={filter === 'drafts' || filter === 'published' ? filter : 'all'}
          extraFilters={filterControl}
        />
      )}
      {q.error && (
        <Notice error>
          {q.error.message} <button onClick={() => void q.refetch()}>Retry</button>
        </Notice>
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
          <h2 className="text-xl font-semibold">
            {teacher ? 'Shared teaching materials' : 'Continue learning'}
          </h2>
          <div className="learning-lesson-grid">
            {shared.map((s) => (
              <Link
                className="learning-lesson-card"
                key={s.id}
                href={`/console/learn/lessons/${s.id}?tenant=${s.tenantId}`}
              >
                <LessonCover kind={s.preview?.kind} title={s.title} />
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
              ? 'Open a lesson code from your teacher, or explore public lessons.'
              : 'Try a different subject or clear your filters to see all your lessons.'}
          </p>
          <div className="learning-inline-actions">
            <button type="button" className={action} onClick={clearFilters}>
              Clear filters
            </button>
            {filter === 'shared' && (
              <Link className={action} href="/console/learn/join">
                Open a lesson code
              </Link>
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
                  .then((r) => router.push(`/console/learn/drafts/${r.plan.id}`))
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
      <section className="learning-examples" aria-label="Explore examples">
        <div>
          <h2>Try a complete example</h2>
          <p>Start exploring now. No setup or AI generation needed.</p>
        </div>
        <div className="learning-lesson-grid">
          {[
            ['geometry', '3D components', 'model', 'Select, isolate and understand each part.'],
            [
              'diagram',
              'An educational diagram',
              'diagram',
              'Follow connections and match components.',
            ],
            [
              'process',
              'A process and sequence',
              'process',
              'Put a workflow in order and test a decision.',
            ],
          ].map(([key, label, kind, description]) => (
            <button
              key={key}
              className="learning-example-card"
              disabled={!ready || !!busy}
              onClick={() => void example(key!)}
              aria-label={label}
            >
              <LessonCover kind={kind as LessonVisualKind} />
              <span>
                <strong>{busy === key ? 'Opening…' : label}</strong>
                <small>{description}</small>
                <ArrowUpRight size={17} />
              </span>
            </button>
          ))}
        </div>
      </section>
    </LearningLayout>
  );
}
