'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  finishJob, isAway, notify, readSeen, remind, turnOff, turnOn, useNotifyState, watchedJobs, writeSeen,
} from '../lib/browser-notify';
import { freshUpdates, inboxMessages, jobEnded, jobMessage, WATCH_MS, type InboxItem, type JobState } from '../lib/notify-messages';
import { formatBytes } from '../lib/format';
import { clearKeptModels, onKeptModelsChange, reminderDue } from '../lib/model-browser-cache';
import { useSession } from '../lib/session';
import { useToast } from './toast';

const CHECK_MS = 10_000;

/** Lives in the workspace frame: follows running work and new updates on every page. */
export function BrowserNotifications({ updates }: { updates: readonly InboxItem[] | undefined }) {
  const userId = useSession().session?.user.id;
  const toast = useToast();
  const client = useQueryClient();
  const pathname = usePathname();

  useEffect(() => {
    if (!userId) return;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        for (const job of watchedJobs(userId)) {
          if (Date.now() - job.at > WATCH_MS) {
            finishJob(userId, job.id);
            continue;
          }
          let task: JobState;
          try {
            ({ task } = await apiFetch<{ task: JobState }>(`/learning/tasks/${job.id}`));
          } catch (error) {
            // Gone, or not this workspace's. An outage is tried again.
            if ([403, 404].includes((error as { status?: number }).status ?? 0)) finishJob(userId, job.id);
            continue;
          }
          if (!jobEnded(task.status) || !finishJob(userId, job.id)) continue;
          const message = jobMessage(job, task);
          if (!message) continue;
          void client.invalidateQueries({ queryKey: ['notifications'] });
          if (isAway()) notify(userId, message, `lc-job:${job.id}`, job.from);
          // The page it was started on shows the result itself.
          else if (location.pathname !== job.from.split('?')[0]) toast.info(message.title, message.body);
        }
      } finally {
        checking = false;
      }
    };
    const timer = setInterval(() => void check(), CHECK_MS);
    void check();
    return () => clearInterval(timer);
  }, [userId, toast, client, pathname]);

  useEffect(() => {
    if (!userId || !updates) return;
    const { fresh, seen } = freshUpdates(updates, readSeen(userId));
    writeSeen(userId, seen);
    for (const { id, ...message } of inboxMessages(fresh)) notify(userId, message, `lc-update:${id}`);
  }, [userId, updates]);

  // The browser is keeping more 3D models than this person wants.
  useEffect(() => {
    if (!userId) return;
    let checking = false;
    const check = async () => {
      // Never over a lesson that is being presented; the next look says it.
      if (checking || document.fullscreenElement) return;
      checking = true;
      const bytes = await reminderDue(userId).finally(() => { checking = false; });
      if (bytes === null) return;
      const title = `Your browser is keeping ${formatBytes(bytes)} of 3D models`;
      const body = 'Clear them to free up space. Your work stays safe.';
      if (await remind(userId, { title, body, href: '/workspace/settings?section=data' }, 'lc-models')) return;
      const id = toast.info(title, body, {
        label: 'Clear',
        run: () => void clearKeptModels(userId).then(
          () => toast.success('Browser cache cleared'),
          () => toast.dismiss(id),
        ),
      });
    };
    const look = () => void check();
    look();
    const stop = onKeptModelsChange(look);
    document.addEventListener('fullscreenchange', look);
    return () => {
      stop();
      document.removeEventListener('fullscreenchange', look);
    };
  }, [userId, toast]);
  return null;
}

function useSwitch() {
  const state = useNotifyState();
  const userId = useSession().session?.user.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function set(on: boolean) {
    if (!userId) return;
    setError('');
    if (!on) return turnOff(userId);
    setBusy(true);
    try {
      await turnOn(userId);
    } catch {
      setError('This browser couldn’t switch notifications on. Check its settings and try again.');
    } finally {
      setBusy(false);
    }
  }
  return { state, busy, error, set };
}

/** In Settings > Notifications. */
export function BrowserNotificationSetting() {
  const { state, busy, error, set } = useSwitch();
  if (!state) return null;
  const help = {
    unsupported: 'This browser can’t show notifications from websites. Your updates are still listed on the Notifications page.',
    blocked: 'Your browser blocks notifications from LessonCloud. Allow them in its settings for this site, then switch this on.',
    off: 'Hear when a lesson, picture or simulation is ready, or an update arrives, while you work in another tab.',
    on: 'You’ll hear when your work is ready or an update arrives, as long as LessonCloud is open in a tab.',
  }[state];
  return (
    <label className="learning-reminder-setting">
      <input
        type="checkbox"
        checked={state === 'on'}
        disabled={busy || state === 'unsupported' || state === 'blocked'}
        onChange={(e) => void set(e.target.checked)}
      />
      <span>
        <strong>Browser notifications on this device</strong>
        <small>{help}</small>
      </span>
      {error && <small role="alert">{error}</small>}
    </label>
  );
}

/** In Settings > Your Data, under the reminder about kept models. */
export function CacheReminderSwitch() {
  const { state, busy, error, set } = useSwitch();
  if (!state) return null;
  const help = {
    unsupported: 'You’ll see the reminder inside LessonCloud. This browser can’t show notifications from websites.',
    blocked: 'You’ll see the reminder inside LessonCloud. To get a browser notification, allow them for this site in your browser’s settings.',
    off: 'You’ll see the reminder inside LessonCloud. Turn on browser notifications to get it from your browser too.',
    on: 'The reminder comes as a browser notification.',
  }[state];
  return (
    <div className="settings-cache-row">
      <small>{help}</small>
      {state === 'off' && (
        <button type="button" disabled={busy} onClick={() => void set(true)}>{busy ? 'Turning on…' : 'Turn on'}</button>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

/** Beside work that takes a while. Nothing where notifications can't be switched on. */
export function NotifyOffer() {
  const { state, busy, error, set } = useSwitch();
  if (state !== 'on' && state !== 'off') return null;
  if (state === 'on')
    return (
      <p className="notify-offer">
        <BellRing size={14} aria-hidden /> We’ll notify you when it’s ready.
      </p>
    );
  return (
    <>
      <button type="button" className="notify-offer" disabled={busy} onClick={() => void set(true)}>
        <Bell size={14} aria-hidden /> Notify me when it’s ready
      </button>
      {error && <p role="alert" className="notify-offer">{error}</p>}
    </>
  );
}
