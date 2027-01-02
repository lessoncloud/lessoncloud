'use client';
/**
 * Notifications from the browser, for people who are in another tab or program.
 *
 * They are shown by this device itself while LessonCloud is open in a tab, also in the background.
 * Nothing is sent through a push service. Each person switches them on per device; the choice is
 * kept in the browser under their own id, so the next person on a shared computer starts with "off".
 */
import { useCallback, useSyncExternalStore } from 'react';
import { NOTIFY_LATER_KEY, useSession } from './session';
import type { Message, WatchedJob } from './notify-messages';

export type NotifyState = 'unsupported' | 'blocked' | 'off' | 'on';
const CHANGED = 'lc-notify-changed';
const SCOPE = '/notify/';
const choiceKey = (userId: string) => `lc-notify:${userId}`;
const jobsKey = (userId: string) => `lc-notify-jobs:${userId}`;
const seenKey = (userId: string) => `lc-notify-seen:${userId}`;

/** Private windows and full storage must never break the page. */
function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* It is only remembered until the page closes. */ }
}

export function notifyState(userId: string | undefined): NotifyState {
  if (!userId || !('Notification' in window) || !('serviceWorker' in navigator) || !window.isSecureContext) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && read(choiceKey(userId)) === 'on' ? 'on' : 'off';
}
function subscribe(changed: () => void) {
  // The permission can be changed in the browser's own settings, and the choice in another tab.
  const events = [CHANGED, 'focus', 'storage'];
  for (const e of events) window.addEventListener(e, changed);
  return () => { for (const e of events) window.removeEventListener(e, changed); };
}
/** Null until the browser has been asked, so nothing flashes. */
export function useNotifyState(): NotifyState | null {
  const userId = useSession().session?.user.id;
  return useSyncExternalStore<NotifyState | null>(subscribe, () => notifyState(userId), () => null);
}

async function worker(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register('/notify-sw.js', { scope: SCOPE });
  const starting = registration.active ? null : (registration.installing ?? registration.waiting);
  if (starting && starting.state !== 'activated')
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The notification helper didn’t start.')), 8000);
      starting.addEventListener('statechange', () => {
        if (starting.state !== 'activated') return;
        clearTimeout(timer);
        resolve();
      });
    });
  return registration;
}
async function show(message: Message, tag: string, from?: string) {
  const registration = await worker();
  await registration.showNotification(message.title, {
    body: message.body, tag, icon: '/logo/icon-192.png', data: { href: message.href, from },
  });
}

/** Call from a click: browsers only ask for permission then. */
export async function turnOn(userId: string): Promise<NotifyState> {
  const permission = await Notification.requestPermission();
  if (permission === 'granted') {
    // Shown at once, so the person sees whether their computer lets them through.
    await show({ title: 'Notifications are on', body: 'We’ll tell you when your work is ready, while LessonCloud is open in a tab.', href: '/workspace/notifications' }, 'lc-on');
    write(choiceKey(userId), 'on');
  }
  window.dispatchEvent(new Event(CHANGED));
  return notifyState(userId);
}
/** Also the answer "No thanks": a person who said no isn't asked again on this device. */
export function turnOff(userId: string) {
  write(choiceKey(userId), 'off');
  window.dispatchEvent(new Event(CHANGED));
}
/** Ask after each sign-in until the person switches them on or says no. Closing the question waits for the next sign-in. */
export const shouldAsk = (userId: string) =>
  notifyState(userId) === 'off' && read(choiceKey(userId)) !== 'off' && read(NOTIFY_LATER_KEY) !== userId;
export const askLater = (userId: string) => write(NOTIFY_LATER_KEY, userId);

/** Someone looking at LessonCloud needs no notification. */
export const isAway = () => document.visibilityState === 'hidden' || !document.hasFocus();

/** Shows it when the person is away and has switched notifications on. One per `tag`. */
export function notify(userId: string | undefined, message: Message, tag: string, from?: string) {
  if (!isAway() || notifyState(userId) !== 'on') return;
  void show(message, tag, from).catch((e: Error) => console.warn('[notify]', e.message));
}
/** For a reminder the person asked for: also shown while they look at LessonCloud. False when it can't be. */
export async function remind(userId: string, message: Message, tag: string): Promise<boolean> {
  if (notifyState(userId) !== 'on') return false;
  return show(message, tag).then(() => true, () => false);
}
/** For work that ends on the page it was started on. */
export function useNotify() {
  const userId = useSession().session?.user.id;
  return useCallback((title: string, body: string) => {
    const here = location.pathname + location.search;
    notify(userId, { title, body, href: here }, `lc-page:${here}`, here);
  }, [userId]);
}

export function watchedJobs(userId: string): WatchedJob[] {
  try {
    const all = JSON.parse(read(jobsKey(userId)) ?? '[]') as unknown;
    return Array.isArray(all) ? (all as WatchedJob[]) : [];
  } catch {
    return [];
  }
}
const saveJobs = (userId: string, jobs: WatchedJob[]) => write(jobsKey(userId), jobs.length ? JSON.stringify(jobs.slice(-10)) : null);
/** True for the one tab that gets to announce it. */
export function finishJob(userId: string, id: string) {
  const jobs = watchedJobs(userId);
  if (!jobs.some((j) => j.id === id)) return false;
  saveJobs(userId, jobs.filter((j) => j.id !== id));
  return true;
}
/** Follows a task wherever the person goes in the workspace, until it ends. */
export function useWatchJob() {
  const userId = useSession().session?.user.id;
  return useCallback((id: string, kind: WatchedJob['kind'], title?: string) => {
    if (!userId) return;
    const job = { id, kind, from: location.pathname + location.search, at: Date.now(), ...(title ? { title: title.slice(0, 120) } : {}) };
    saveJobs(userId, [...watchedJobs(userId).filter((j) => j.id !== id), job]);
  }, [userId]);
}

export const readSeen = (userId: string) => read(seenKey(userId));
export const writeSeen = (userId: string, at: string) => write(seenKey(userId), at);
