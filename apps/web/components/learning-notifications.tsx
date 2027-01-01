'use client';
import { LeavingQuestion } from './leaving-question';
import { useListQuery } from '../lib/use-list-query';
import { useState } from 'react';
import Link from 'next/link';
import { useSession } from '../lib/session';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellOff, CheckCheck, BookOpen, Users, Box, ArrowUpRight } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useRegionalSettings } from '../lib/regional-settings';
import { LearningLayout, Notice } from './learning-ui';
import { RowsSkeleton } from './skeletons';
import { BrowserNotificationSetting } from './browser-notifications';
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
      description="Updates from your learning and workspace, in one place."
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
        <button disabled={busy || !first?.unreadCount} onClick={() => void read()}>
          <CheckCheck size={17} />
          Mark all read
        </button>
      </div>
      <BrowserNotificationSetting />
      <ReminderSetting />
      <NewsletterSetting />
      {error && <Notice error>{error}</Notice>}
      {q.error && !q.isFetchNextPageError && (
        <Notice error>
          We couldn’t refresh your updates.{' '}
          <button className="underline" disabled={q.isFetching} onClick={() => void q.refetch()}>
            Try again
          </button>
        </Notice>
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
              : 'Your learning and workspace updates will appear here.'}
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
        <Notice error>Older updates couldn’t load. Your current list is still available.</Notice>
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

/** Email and in-app reminders about lessons that were created but never published. */
function ReminderSetting() {
  const { session } = useSession();
  const client = useQueryClient();
  const key = ['notification-preferences', session?.tenant.id, session?.user.id];
  const prefs = useQuery({
    queryKey: key,
    enabled: !!session,
    queryFn: () => apiFetch<{ publishReminders: boolean }>('/notifications/preferences'),
  });
  const save = useMutation({
    mutationFn: (publishReminders: boolean) =>
      apiFetch<{ publishReminders: boolean }>('/notifications/preferences', {
        method: 'PUT',
        body: { publishReminders },
      }),
    onSuccess: (data) => client.setQueryData(key, data),
  });
  if (!prefs.data) return null;
  return (
    <label className="learning-reminder-setting">
      <input
        type="checkbox"
        checked={prefs.data.publishReminders}
        disabled={save.isPending || !!session?.readOnly}
        onChange={(e) => save.mutate(e.target.checked)}
      />
      <span>
        <strong>Remind me about unpublished lessons</strong>
        <small>One reminder per lesson, at most once a week, here and by email.</small>
      </span>
      {save.isError && <small role="alert">Couldn’t save. Try again.</small>}
    </label>
  );
}

function NewsletterSetting() {
  const { session } = useSession();
  const client = useQueryClient();
  const key = ['newsletter-subscription', session?.tenant.id, session?.user.id];
  type Choice = { offered: boolean; weekly: boolean; askWhy?: boolean };
  const mine = useQuery({ queryKey: key, enabled: !!session, queryFn: () => apiFetch<Choice>('/newsletter/subscription') });
  const save = useMutation({
    mutationFn: (weekly: boolean) => apiFetch<Choice>('/newsletter/subscription', { method: 'PUT', body: { weekly } }),
    onSuccess: (data) => client.setQueryData(key, data),
  });
  if (!mine.data?.offered) return null;
  return (
    <>
    <label className="learning-reminder-setting">
      <input type="checkbox" checked={mine.data.weekly} disabled={save.isPending || !!session?.readOnly} onChange={(e) => save.mutate(e.target.checked)} />
      <span>
        <strong>Email me “Plan Your Week”</strong>
        <small>A short newsletter every Sunday: a lesson to open, three ideas and a teaching tip.</small>
      </span>
      {save.isError && <small role="alert">Couldn’t save. Try again.</small>}
    </label>
    {mine.data.askWhy && !mine.data.weekly && (
      <div className="learning-leaving"><LeavingQuestion /></div>
    )}
    </>
  );
}
