'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { events, noteActivity, pageEvent, type ActivityEvent } from '../lib/activity';
import { API_PUBLIC_BASE } from '../lib/api';
import { useSession } from '../lib/session';

function subscribe(refresh: () => void) {
  window.addEventListener('storage', refresh);
  window.addEventListener('lc:preference', refresh);
  return () => {
    window.removeEventListener('storage', refresh);
    window.removeEventListener('lc:preference', refresh);
  };
}

function usePreference() {
  const { session, can, hasRole } = useSession();
  const account = session?.user.id;
  const eligible = !!account && can('learning:manage') && !hasRole('Learner') && !session?.readOnly;
  const key = 'lc:share-activity:' + account;
  const read = useCallback(() => {
    try { return eligible && localStorage.getItem(key) === 'yes'; } catch { return false; }
  }, [eligible, key]);
  const enabled = useSyncExternalStore(subscribe, read, () => false);
  return { account, eligible, enabled, key, read };
}

export function ActivityPreference() {
  const { eligible, enabled, key } = usePreference();
  if (!eligible) return null;
  return (
    <label className="learning-settings-connector">
      <span>Share feature use and active time on this browser to improve LessonCloud.
        Administrators can see your activity for up to 90 days. No prompts or files are included.</span>
      <input type="checkbox" checked={enabled} onChange={(event) => {
        try {
          if (event.target.checked) localStorage.setItem(key, 'yes');
          else localStorage.removeItem(key);
          window.dispatchEvent(new Event('lc:preference'));
        } catch { /* Browser storage disabled. Tracking stays off. */ }
      }} />
    </label>
  );
}

/** A visit ends on reload or after 30 minutes idle. No persistent visitor ID. */
export function ActivityTracker() {
  const { enabled, account, read } = usePreference();
  const path = usePathname();
  useEffect(() => {
    if (!enabled || !account || !crypto.randomUUID) return;
    let visit = crypto.randomUUID();
    let last = Date.now();
    let seconds = 0;
    let pending: ActivityEvent[] = [];
    const touch = () => {
      const now = Date.now();
      if (now - last > 1_800_000) visit = crypto.randomUUID();
      last = now;
    };
    const flush = () => {
      if ((!seconds && !pending.length) || !read()) return;
      const body = JSON.stringify({ account, visit, seconds, events: pending });
      seconds = 0;
      pending = [];
      void fetch(API_PUBLIC_BASE + '/activity', {
        method: 'POST', keepalive: true, credentials: 'include',
        headers: { 'Content-Type': 'application/json' }, body,
      }).catch(() => undefined);
    };
    const collect = (e: Event) => {
      const name = (e as CustomEvent<ActivityEvent>).detail;
      if (!events.includes(name) || document.hidden) return;
      touch();
      pending.push(name);
      if (pending.length >= 20) flush();
    };
    const visibility = () => { if (document.hidden) flush(); else touch(); };
    const tick = setInterval(() => {
      if (!document.hidden && document.hasFocus() && Date.now() - last < 60_000) seconds += 5;
      if (seconds >= 60) flush();
    }, 5000);
    const send = setInterval(flush, 60_000);
    const activity = ['pointerdown', 'keydown', 'scroll'] as const;
    for (const event of activity) window.addEventListener(event, touch, true);
    window.addEventListener('lc:activity', collect);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      clearInterval(tick);
      clearInterval(send);
      for (const event of activity) window.removeEventListener(event, touch, true);
      window.removeEventListener('lc:activity', collect);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', visibility);
      flush();
    };
  }, [enabled, account, read]);
  useEffect(() => {
    const event = pageEvent(path);
    if (enabled && event) noteActivity(event);
  }, [enabled, account, path]);
  return null;
}
