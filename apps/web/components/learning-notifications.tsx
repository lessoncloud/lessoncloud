'use client';
import { useListQuery } from '../lib/use-list-query';
import { useState } from 'react';
import Link from 'next/link';
import { useSession } from '../lib/session';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { BellOff, CheckCheck, BookOpen, Users, Box, ArrowUpRight, Settings } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useRegionalSettings } from '../lib/regional-settings';
import { LearningLayout, } from './learning-ui';
import { RowsSkeleton } from './skeletons';
import { ActionProblem, LoadProblem } from './ui/problem';
interface Item {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}
export function LearningNotifications() {
  const { formatter } = useRegionalSettings();
  const { params, update } = useListQuery();
  const unreadOnly = params.get('view') === 'unread';
  const client = useQueryClient(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const { session } = useSession();
  const q = useInfiniteQuery({
    queryKey: ['notifications', session?.tenant.id, session?.user.id, unreadOnly],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      apiFetch<{
        items: Item[];
        unreadCount: number;
        total: number;
        page: number;
        totalPages: number;
      }>(`/notifications?pageSize=20&page=${pageParam}&unreadOnly=${unreadOnly}`, { signal }),
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  });
  const first = q.data?.pages[0];
  async function read(ids?: string[]) {
    setBusy(true);
    setError('');
    try {
      await apiFetch('/notifications/read', { method: 'POST', body: ids ? { ids } : {} });
      await client.invalidateQueries({ queryKey: ['notifications'] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const items = Array.from(
    new Map(
      q.data?.pages.flatMap((page) => page.items.map((item) => [item.id, item] as const)),
    ).values(),
  );
  return (
    <LearningLayout
      title="Notifications"
      description="Your latest updates, in one place."
    >
      <div className="learning-inbox-toolbar">
        <div role="group" aria-label="Notification filter">
          <button aria-pressed={!unreadOnly} onClick={() => update({ view: null })}>
            All updates
          </button>
          <button aria-pressed={unreadOnly} onClick={() => update({ view: 'unread' })}>
            Unread {first?.unreadCount}
          </button>
        </div>
        <div>
          <button disabled={busy || !first?.unreadCount} onClick={() => void read()}>
            <CheckCheck size={17} />
            Mark all read
          </button>
          <Link href="/workspace/settings?section=notifications" aria-label="Notification settings" title="Notification settings">
            <Settings size={17} aria-hidden />
          </Link>
        </div>
      </div>
      {error && <ActionProblem message={error} />}
      {q.error && !q.isFetchNextPageError && (
        q.data ? (
          <ActionProblem message="We couldn’t check for new updates." action={{ label: 'Try again', run: () => void q.refetch() }} />
        ) : (
          <LoadProblem title="Your updates didn’t load" error={q.error} retry={() => void q.refetch()} pending={q.isFetching} />
        )
      )}
      {q.isPending && (
        <RowsSkeleton label="Loading your updates…" count={6} />
      )}
      {q.data && !q.error && !items.length && (
        <div className="learning-empty">
          <BellOff size={38} />
          <h2>{unreadOnly ? 'You’re all caught up' : 'A quiet space, for now'}</h2>
          <p>
            {unreadOnly
              ? 'There are no unread updates.'
              : 'Your updates will appear here.'}
          </p>
          <Link href="/workspace/lessons">
            Explore your lessons <ArrowUpRight size={16} />
          </Link>
        </div>
      )}
      <div className="learning-inbox">
        {items.map((i) => {
          const isLesson = /lesson|learning/.test(i.type),
            isInvite = /invit|member/.test(i.type),
            Icon = isLesson ? BookOpen : isInvite ? Users : Box;
          const title =
            typeof i.payload.title === 'string'
              ? i.payload.title
              : i.type.replace(/[_.]/g, ' ').replace(/^./, (c) => c.toUpperCase());
          return (
            <article key={i.id} className={i.readAt ? '' : 'is-unread'}>
              <div className="learning-update-icon">
                <Icon size={21} />
              </div>
              <div>
                <h2>
                  {typeof i.payload.href === 'string' && i.payload.href.startsWith('/workspace/') ? (
                    <Link
                      href={i.payload.href}
                      onClick={() => {
                        if (!i.readAt) void read([i.id]);
                      }}
                    >
                      {title}
                    </Link>
                  ) : (
                    title
                  )}
                </h2>
                {typeof i.payload.body === 'string' && <p>{i.payload.body}</p>}
                <time dateTime={i.createdAt}>{formatter?.format(new Date(i.createdAt)) ?? '…'}</time>
              </div>
              {!i.readAt && (
                <button
                  aria-label={`Mark as read — ${title}`}
                  disabled={busy}
                  onClick={() => void read([i.id])}
                >
                  Mark as read
                </button>
              )}
            </article>
          );
        })}
      </div>
      {q.isFetchNextPageError && (
        <ActionProblem message="Older updates didn’t load. The list you have is still here." />
      )}
      {(q.hasNextPage || q.isFetchNextPageError) && (
        <div className="flex flex-wrap items-center justify-center gap-4">
          <span role="status" className="text-sm text-ink-dim">
            {items.length} of {first?.total} updates
          </span>
          <button
            className="agent-pill"
            disabled={q.isFetching || busy}
            onClick={() => void q.fetchNextPage()}
          >
            {q.isFetchingNextPage
              ? 'Loading…'
              : q.isFetchNextPageError
                ? 'Retry older updates'
                : 'Show older updates'}
          </button>
        </div>
      )}
    </LearningLayout>
  );
}
