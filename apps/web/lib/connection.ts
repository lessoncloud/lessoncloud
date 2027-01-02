/**
 * Whether the browser can reach LessonCloud.
 *
 * A request that gets no answer reports it here (lib/api.ts). One check then decides whether it was a
 * passing hiccup or a real interruption, and keeps checking until the connection is back. The notice
 * is drawn once for the whole site by components/connection-notice.tsx.
 *
 * apps/academy-app/lib/connection.ts is a copy: change both together.
 */
export type Connection = 'ok' | 'offline' | 'unreachable' | 'back';

export const OFFLINE_MESSAGE = 'You’re offline. Reconnect and try again.';
export const UNREACHABLE_MESSAGE = 'We couldn’t reach LessonCloud. Check your connection and try again.';

/** Seconds between checks while the connection is down. */
const WAITS = [2, 4, 8, 15];
const CHECK_TIMEOUT_MS = 8_000;
const SHOW_BACK_MS = 2_600;

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** What to tell a person whose request got no answer. */
export const connectionMessage = () => (isOffline() ? OFFLINE_MESSAGE : UNREACHABLE_MESSAGE);

/** The request was stopped on purpose, which is not a failure. */
export const wasCancelled = (error: unknown) => (error as { name?: string } | null)?.name === 'AbortError';

/** The plain words for an HTTP status when the server sent none. */
export function statusMessage(status: number): string {
  if (status === 401) return 'Your session has ended. Sign in again to continue.';
  if (status === 403) return 'You don’t have access to this.';
  if (status === 404) return 'We couldn’t find this. It may have been moved or removed.';
  if (status === 413) return 'This file is too large to send.';
  if (status === 429) return 'That was a lot of tries at once. Wait a minute and try again.';
  if (status === 408 || status === 504) return 'This is taking longer than usual. Try again in a moment.';
  if (status === 0 || status >= 500) return 'Something went wrong on our side. Try again in a moment.';
  return 'That didn’t work. Try again.';
}

export function createConnection(reachable: () => Promise<boolean>) {
  let state: Connection = 'ok';
  let checking = false;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const watchers = new Set<() => void>();
  const restored = new Set<() => void>();

  function set(next: Connection) {
    if (next === state) return;
    state = next;
    for (const watcher of watchers) watcher();
  }

  async function check(): Promise<void> {
    if (checking) return;
    checking = true;
    clearTimeout(timer);
    const ok = await reachable().catch(() => false);
    checking = false;
    if (!ok) {
      set(isOffline() ? 'offline' : 'unreachable');
      timer = setTimeout(() => void check(), WAITS[Math.min(tries++, WAITS.length - 1)]! * 1000);
      return;
    }
    tries = 0;
    if (state !== 'offline' && state !== 'unreachable') return;
    set('back');
    for (const listener of restored) listener();
    timer = setTimeout(() => set('ok'), SHOW_BACK_MS);
  }

  return {
    get: () => state,
    /** A request got no answer, or the browser said the network changed. */
    check,
    subscribe(watcher: () => void) {
      watchers.add(watcher);
      return () => void watchers.delete(watcher);
    },
    /** Runs each time the connection comes back, so what failed can be loaded again. */
    onRestored(listener: () => void) {
      restored.add(listener);
      return () => void restored.delete(listener);
    },
    /** True as soon as LessonCloud answers; false if it hasn't within `ms`. */
    restored(ms: number): Promise<boolean> {
      return new Promise((resolve) => {
        const finish = (ok: boolean) => {
          clearInterval(poll);
          clearTimeout(limit);
          resolve(ok);
        };
        // The first check decides whether there is an interruption at all.
        const poll = setInterval(() => void (!checking && (state === 'ok' || state === 'back') && finish(true)), 500);
        const limit = setTimeout(() => finish(false), ms);
      });
    },
  };
}

/** Any answer from the app itself counts; a gateway's error page means the app behind it is down. */
export const canReach = (url: string) => async () => {
  const response = await fetch(url, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
  return response.status !== 502 && response.status !== 504;
};
