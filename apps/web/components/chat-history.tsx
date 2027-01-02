'use client';
/** Saved lesson conversations and agent chats: the list, and the drawer that shows all of them. */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Trash2, X } from 'lucide-react';
import type { LessonSessionSummary } from '@lessoncloud/types';
import { apiFetch } from '../lib/api';
import { cn } from '../lib/cn';
import { createLessonPath } from '../lib/workspace-nav';
import { Button } from './ui/button';
import { Skeleton } from './ui/feedback';
import { ActionProblem, LoadProblem } from './ui/problem';

/** Where a saved conversation opens. */
export const chatPath = (item: LessonSessionSummary) =>
  item.kind === 'chat' ? `/workspace/lesson-builder?thread=${item.id}` : `${createLessonPath}?session=${item.id}`;

export const STATUS_LABEL: Record<NonNullable<LessonSessionSummary['status']>, string> = {
  started: 'In progress',
  outline: 'Outline ready',
  building: 'Writing',
  stopped: 'Didn’t finish',
  ready: 'Lesson ready',
};

export const when = (iso: string) => {
  const date = new Date(iso);
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (days < 1 && new Date().getDate() === date.getDate())
    return date.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: 'short' });
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

export function useSessions() {
  return useQuery({
    queryKey: ['lesson-sessions'],
    queryFn: () =>
      apiFetch<{ sessions: LessonSessionSummary[] }>('/learning/lesson-wizard/sessions'),
    staleTime: 10_000,
    // A lesson being written changes its status without anyone touching this page.
    refetchInterval: (q) => (q.state.data?.sessions.some((s) => s.status === 'building') ? 15_000 : false),
  });
}

/** Every saved conversation, to search, open again or delete. */
export function ChatHistory({
  current,
  onOpen,
  onClose,
  onDeleted,
}: {
  current: string;
  onOpen: (item: LessonSessionSummary) => void;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const sessions = useSessions();
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const items = (sessions.data?.sessions ?? []).filter((item) =>
    item.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const groups: [string, LessonSessionSummary[]][] = [
    ['Lessons', items.filter((item) => item.kind === 'lesson')],
    ['Agent chats', items.filter((item) => item.kind === 'chat')],
  ];
  async function remove(id: string) {
    setError('');
    try {
      await apiFetch(`/learning/agent/threads/${id}`, { method: 'DELETE' });
      setConfirm('');
      onDeleted(id);
      await sessions.refetch();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div
      className="fixed inset-0 z-[60] bg-[rgb(22_27_46/0.32)]"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-title"
        className="absolute inset-y-0 right-0 flex w-full max-w-[400px] flex-col border-l border-hairline bg-surface shadow-float"
      >
        <header className="flex items-center gap-2 border-b border-hairline px-5 py-4">
          <h2 id="history-title" className="mr-auto text-[16px] font-bold text-ink">
            Chat history
          </h2>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-ink-dim"
            aria-label="Close history"
            onClick={onClose}
          >
            <X size={17} />
          </Button>
        </header>
        <div className="border-b border-hairline px-5 py-3">
          <div className="relative">
            <Search
              size={15}
              aria-hidden
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <input
              autoFocus
              aria-label="Search history"
              value={query}
              placeholder="Search conversations"
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 w-full rounded-control border border-hairline-strong bg-surface pl-8 pr-3 text-[14px] text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-brand focus:outline-none focus-visible:!outline-none focus-visible:ring-[3px] focus-visible:ring-heat-12"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-3">
          {sessions.isLoading ? (
            <div className="space-y-2 px-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : sessions.error ? (
            <LoadProblem compact title="Your chats didn’t load" error={sessions.error} retry={() => void sessions.refetch()} pending={sessions.isFetching} />
          ) : items.length === 0 ? (
            <p className="px-2 py-6 text-center text-[14px] text-ink-dim">
              {query ? 'Nothing matches that.' : 'Your lesson conversations will show up here.'}
            </p>
          ) : (
            groups.map(([label, list]) =>
              list.length ? (
                <section key={label} className="mb-4" aria-label={label}>
                  <h3 className="px-2 pb-1.5 text-[12px] font-semibold text-ink-faint">{label}</h3>
                  <ul>
                    {list.map((item) => (
                      <li key={item.id} className="group relative">
                        {confirm === item.id ? (
                          <div className="flex items-center gap-2 rounded-control bg-[#fdf3f3] px-2.5 py-2">
                            <span className="min-w-0 flex-1 truncate text-[13px] text-ink">
                              Delete “{item.title}”?
                            </span>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-ink-dim"
                              onClick={() => setConfirm('')}
                            >
                              Keep
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="border-[#f3c9c9] text-state-rejected"
                              onClick={() => void remove(item.id)}
                            >
                              Delete
                            </Button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpen(item)}
                              aria-current={item.id === current ? 'true' : undefined}
                              className={cn(
                                'block w-full rounded-control px-2.5 py-2 pr-10 text-left transition-colors duration-150 ease-standard hover:bg-veil-4',
                                item.id === current && 'bg-heat-8 hover:bg-heat-8',
                              )}
                            >
                              <span className="block truncate text-[14px] font-semibold text-ink">
                                {item.title}
                              </span>
                              <span className="block truncate text-[12.5px] text-ink-dim">
                                {[
                                  item.kind === 'chat'
                                    ? 'Opens in the lesson agent'
                                    : item.status
                                      ? STATUS_LABEL[item.status]
                                      : '',
                                  item.detail,
                                  when(item.updatedAt),
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${item.title}`}
                              onClick={() => setConfirm(item.id)}
                              className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-control text-ink-faint opacity-0 transition-opacity hover:bg-veil-6 hover:text-state-rejected focus-visible:opacity-100 group-hover:opacity-100"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null,
            )
          )}
          {error ? <ActionProblem message={error} /> : null}
        </div>
      </aside>
    </div>
  );
}
