'use client';
import { useRegionalSettings } from '../lib/regional-settings';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Eye, GitBranch, Globe, Lock, PencilLine, Sparkles, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { RowsSkeleton } from './skeletons';

type HistoryRelease = {
  id: string;
  tenantId: string;
  revision: number;
  reviewed: boolean;
  visibility: 'private' | 'institution' | 'public';
  licenseStatus: string | null;
  createdAt: string;
};
type History = {
  plan: { revision: number; createdAt: string; updatedAt: string };
  releases: HistoryRelease[];
};

const AUDIENCE = {
  public: { label: 'Public', Icon: Globe },
  institution: { label: 'Institution', Icon: Users },
  private: { label: 'Private', Icon: Lock },
} as const;

/**
 * The lesson's versions as a timeline: the trunk is every published release, newest on top;
 * Study previews hang off it as small dots; the current draft branches from the last release
 * when it has changes that aren't published yet.
 */
export function LessonHistory({
  planId,
  revision,
  dirty,
  refreshKey,
}: {
  planId: string;
  revision: number;
  dirty: boolean;
  refreshKey?: string;
}) {
  const { formatter } = useRegionalSettings();
  const when = (iso: string) => formatter?.format(new Date(iso)) ?? '…';
  const q = useQuery({
    queryKey: ['lesson-history', planId, revision, refreshKey],
    queryFn: () => apiFetch<History>(`/learning/lesson-plans/${planId}/history`),
  });
  if (q.isPending) return <RowsSkeleton label="Loading versions…" count={4} compact />;
  if (q.error || !q.data) return <p className="lesson-history-empty">Versions couldn’t load.</p>;
  const { plan, releases } = q.data;
  const published = releases.filter((r) => r.reviewed);
  const latest = published.at(-1);
  const changed = dirty || !latest || plan.revision > latest.revision;
  // Newest first; each published version carries the Study previews made after it.
  const rows = [...published].reverse();
  const previewsAfter = (from: number, to: number) =>
    releases.filter((r) => !r.reviewed && r.revision >= from && r.revision < to);
  const firstPublished = published[0]?.revision ?? Infinity;

  return (
    <ol className="lesson-history" aria-label="Version history">
      {changed && (
        <li className="lesson-history-node" data-kind="draft">
          <span className="lesson-history-dot">
            <PencilLine size={12} />
          </span>
          <div>
            <strong>{latest ? 'Changes since the last version' : 'Draft'}</strong>
            <small>
              {dirty ? 'Unsaved edits' : `Saved ${when(plan.updatedAt)}`} · revision {plan.revision}
              {latest ? ` · branches from version ${published.length}` : ''}
            </small>
          </div>
          {latest && <GitBranch size={14} className="lesson-history-branch" aria-hidden />}
        </li>
      )}
      {rows.map((r, i) => {
        const number = published.length - i;
        const { label, Icon } = AUDIENCE[r.visibility] ?? AUDIENCE.private;
        const next = rows[i - 1]?.revision ?? Infinity;
        const previews = previewsAfter(r.revision, next);
        const live = r.id === latest?.id;
        return (
          <li key={r.id} className="lesson-history-node" data-kind="release" data-live={live || undefined}>
            <span className="lesson-history-dot">{number}</span>
            <div>
              <strong>
                Version {number}
                {live && <em>Live</em>}
              </strong>
              <small>
                <Icon size={12} aria-hidden /> {label}
                {r.licenseStatus === 'pending' ? ' · licence pending' : ''} · {when(r.createdAt)} ·
                revision {r.revision}
              </small>
              {previews.length > 0 && (
                <small className="lesson-history-previews">
                  <Eye size={12} aria-hidden /> Previewed in Study {previews.length}{' '}
                  {previews.length === 1 ? 'time' : 'times'}
                </small>
              )}
            </div>
            <Link
              className="lesson-history-open"
              href={`/workspace/lessons/${r.id}?tenant=${r.tenantId}`}
            >
              Open
            </Link>
          </li>
        );
      })}
      {previewsAfter(-Infinity, firstPublished).length > 0 && (
        <li className="lesson-history-node" data-kind="preview">
          <span className="lesson-history-dot">
            <Eye size={11} />
          </span>
          <div>
            <strong>Previewed in Study</strong>
            <small>
              {previewsAfter(-Infinity, firstPublished).length} preview
              {previewsAfter(-Infinity, firstPublished).length === 1 ? '' : 's'} before the first
              version
            </small>
          </div>
        </li>
      )}
      <li className="lesson-history-node" data-kind="start">
        <span className="lesson-history-dot">
          <Sparkles size={11} />
        </span>
        <div>
          <strong>Lesson created</strong>
          <small>{when(plan.createdAt)}</small>
        </div>
      </li>
    </ol>
  );
}
