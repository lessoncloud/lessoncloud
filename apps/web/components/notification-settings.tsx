'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { useSession } from '../lib/session';
import { BrowserNotificationSetting } from './browser-notifications';
import { LeavingQuestion } from './leaving-question';
import { Notice } from './learning-ui';
import { RowsSkeleton } from './skeletons';

type Reminders = { publishReminders: boolean };
type Newsletter = { offered: boolean; weekly: boolean; askWhy?: boolean };

/** Settings > Notifications: what LessonCloud may tell this person about, and how. */
export function NotificationSettings() {
  const { session } = useSession();
  const client = useQueryClient();
  const readOnly = !!session?.readOnly;
  const remindersKey = ['notification-preferences', session?.tenant.id, session?.user.id];
  const newsletterKey = ['newsletter-subscription', session?.tenant.id, session?.user.id];
  const reminders = useQuery({
    queryKey: remindersKey,
    enabled: !!session,
    queryFn: () => apiFetch<Reminders>('/notifications/preferences'),
  });
  const newsletter = useQuery({
    queryKey: newsletterKey,
    enabled: !!session,
    queryFn: () => apiFetch<Newsletter>('/newsletter/subscription'),
  });
  const saveReminders = useMutation({
    mutationFn: (publishReminders: boolean) =>
      apiFetch<Reminders>('/notifications/preferences', { method: 'PUT', body: { publishReminders } }),
    onSuccess: (data) => client.setQueryData(remindersKey, data),
  });
  const saveNewsletter = useMutation({
    mutationFn: (weekly: boolean) =>
      apiFetch<Newsletter>('/newsletter/subscription', { method: 'PUT', body: { weekly } }),
    onSuccess: (data) => client.setQueryData(newsletterKey, data),
  });
  if (reminders.isPending || newsletter.isPending) return <RowsSkeleton label="Loading your settings…" count={3} />;
  const failed = [reminders, newsletter].filter((query) => query.isError && !query.data);
  return (
    <div className="notification-settings">
      <BrowserNotificationSetting />
      {reminders.data && (
        <label className="learning-reminder-setting">
          <input
            type="checkbox"
            checked={reminders.data.publishReminders}
            disabled={saveReminders.isPending || readOnly}
            onChange={(e) => saveReminders.mutate(e.target.checked)}
          />
          <span>
            <strong>Remind me about unpublished lessons</strong>
            <small>One reminder per lesson, at most once a week, in your notifications and by email.</small>
          </span>
          {saveReminders.isError && <small role="alert">Couldn’t save. Try again.</small>}
        </label>
      )}
      {newsletter.data?.offered && (
        <label className="learning-reminder-setting">
          <input
            type="checkbox"
            checked={newsletter.data.weekly}
            disabled={saveNewsletter.isPending || readOnly}
            onChange={(e) => saveNewsletter.mutate(e.target.checked)}
          />
          <span>
            <strong>Email me “Plan Your Week”</strong>
            <small>A short newsletter each week: a lesson to open, three ideas and a teaching tip.</small>
          </span>
          {saveNewsletter.isError && <small role="alert">Couldn’t save. Try again.</small>}
        </label>
      )}
      {newsletter.data?.offered && newsletter.data.askWhy && !newsletter.data.weekly && (
        <div className="learning-leaving">
          <LeavingQuestion />
        </div>
      )}
      {failed.length > 0 && (
        <Notice error>
          We couldn’t load all your settings.{' '}
          <button type="button" className="underline" onClick={() => failed.forEach((query) => void query.refetch())}>
            Try again
          </button>
        </Notice>
      )}
    </div>
  );
}
