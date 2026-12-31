'use client';
import { useListQuery } from '../lib/use-list-query';
import { useEffect, useState } from 'react';
import { usePublicLessons } from '../lib/use-public-lessons';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Compass, ArrowUpRight, Search } from 'lucide-react';
import { ReportContent } from './report-content';
import { LessonCover } from './lesson-cover';
import { apiFetch } from '../lib/api';
import { LearningLayout, Notice, action, control, ListLoading, primaryAction } from './learning-ui';
export function LessonDiscovery() {
  const { params, update } = useListQuery();
  const search = params.get('q') ?? '';
  const [busy, setBusy] = useState(''),
    [error, setError] = useState('');
  const router = useRouter();
  const q = usePublicLessons(search);
  useEffect(() => {
    const lesson = new URLSearchParams(location.search).get('lesson');
    if (lesson)
      apiFetch<{ releaseId: string; tenantId: string }>(`/learning/public-lessons/${lesson}/open`, {
        method: 'POST',
      })
        .then((r) => router.replace(`/workspace/lessons/${r.releaseId}?tenant=${r.tenantId}`))
        .catch((e) => setError(e.message));
  }, []);
  return (
    <LearningLayout
      title="Discover lessons"
      description="Public lessons from teachers and independent authors. Authors review their own material before sharing."
    >
      <label className="grid max-w-lg gap-2 text-sm font-semibold text-ink">
        Find a subject
        <span className="relative">
          <Search
            size={16}
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
          />
          <input
            className={control + ' w-full pl-9 font-normal placeholder:text-ink-faint'}
            maxLength={100}
            type="search"
            value={search}
            placeholder="e.g. photosynthesis, fractions, gear trains"
            onChange={(e) => update({ q: e.target.value })}
          />
        </span>
      </label>
      {error && <Notice error>{error}</Notice>}
      {q.searching && <ListLoading label="Finding public lessons…" />}
      {!q.searching && q.error && (
        <Notice error>
          We couldn’t load the lesson list.{' '}
          <button
            type="button"
            disabled={q.isFetching}
            className={action}
            onClick={() => void q.refetch()}
          >
            {q.isFetching ? 'Trying again…' : 'Try again'}
          </button>
        </Notice>
      )}
      {!q.searching && q.data?.lessons.length === 50 && (
        <p role="status" className="text-sm text-ink-dim">
          Showing the first 50 lessons. Narrow your search for more specific results.
        </p>
      )}
      <section className="learning-lesson-grid">
        {!q.searching &&
          q.data?.lessons.map((l) => (
            <article key={l.id} className="learning-lesson-card">
              <LessonCover title={l.title} lessonId={l.id} />
              <div className="learning-lesson-card-copy">
                <h2 className="text-xl font-semibold">{l.title}</h2>
                <p className="mt-2 line-clamp-5 max-w-prose text-sm text-ink-dim">{l.summary}</p>
                <p className="mt-3 text-xs text-ink-dim">
                  {l.durationMinutes} min · {l.audience} · {l.authorLabel}
                </p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-3">
                <button
                  className={action}
                  disabled={!!busy}
                  onClick={() => {
                    setBusy(l.id);
                    setError('');
                    void apiFetch<{ releaseId: string; tenantId: string }>(
                      `/learning/public-lessons/${l.id}/open`,
                      { method: 'POST' },
                    )
                      .then((r) =>
                        router.push(`/workspace/lessons/${r.releaseId}?tenant=${r.tenantId}`),
                      )
                      .catch((e) => {
                        setError(e.message);
                        setBusy('');
                      });
                  }}
                >
                  {busy === l.id ? 'Opening…' : 'Study lesson'}
                </button>
                <ReportContent target={{ lesson: l.id }} title={l.title} signedIn />
                </div>
              </div>
            </article>
          ))}
      </section>
      {!q.searching && q.data && !q.error && q.data.lessons.length === 0 && (
        <div className="learning-empty">
          <Compass size={38} />
          <h2>{search ? 'No lessons match this subject' : 'No public lessons yet'}</h2>
          <p>
            {search.trim()
              ? 'Try a broader subject or clear your search to see all public lessons.'
              : 'When teachers share a lesson publicly, it appears here. Meanwhile, try a complete example or open a lesson with a code.'}
          </p>
          {search.trim() && (
            <button type="button" className={action} onClick={() => update({ q: null })}>
              Clear search
            </button>
          )}
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/workspace/lessons" className={primaryAction}>
              Try an interactive lesson <ArrowUpRight size={16} />
            </Link>
            <Link href="/workspace/join" className={action}>
              Open a lesson code
            </Link>
          </div>
        </div>
      )}
    </LearningLayout>
  );
}
