'use client';

/**
 * Action feedback.
 *
 * The console fires off asynchronous work constantly — publish, approve, revoke, mint — and until
 * now the only confirmation was a panel quietly re-rendering somewhere further down the page. A
 * user who clicks PUBLISH and sees nothing happen assumes it failed and clicks again, which is how
 * duplicate mints get attempted.
 *
 * One popup at a time slides up at the bottom of the screen and slides away again by itself.
 * Toasts state what happened, and errors stay until they are dismissed: a licence that failed to
 * mint is not a message that should disappear on a timer.
 */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

import { CircleAlert, X } from 'lucide-react';
import { cn } from '../lib/cn';
import { ConnectionNotice } from './connection-notice';

type Tone = 'ok' | 'error' | 'info';

interface ToastAction {
  readonly label: string;
  readonly run: () => void;
}

interface Toast {
  readonly id: number;
  readonly tone: Tone;
  readonly title: string;
  readonly detail?: string | undefined;
  readonly action?: ToastAction | undefined;
  /** Sliding away; removed when that ends. */
  readonly leaving?: boolean;
}

interface ToastApi {
  push: (tone: Tone, title: string, detail?: string) => void;
  success: (title: string, detail?: string) => void;
  /** Returns an id for `dismiss`. */
  failure: (title: string, detail?: string, action?: ToastAction) => number;
  dismiss: (id: number) => void;
  /** With an action it stays until dismissed. Returns an id for `dismiss`. */
  info: (title: string, detail?: string, action?: ToastAction) => number;
}

const ToastContext = createContext<ToastApi | null>(null);

const TONE_STYLE: Record<Tone, { dot: string; ring: string }> = {
  ok: { dot: 'bg-state-published', ring: 'border-state-published' },
  info: { dot: 'bg-brand', ring: 'border-heat-40' },
  error: { dot: 'bg-state-rejected', ring: 'border-state-rejected' },
};

const DISMISS_AFTER_MS: Record<Tone, number | null> = {
  ok: 2_800,
  info: 5_000,
  error: null, // stays put until acknowledged
};

/** Matches the `lc-toast` slide in globals.css. */
const LEAVE_MS = 240;

export function ToastProvider({ children }: { children: ReactNode }) {
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const [toasts, setToasts] = useState<readonly Toast[]>([]);

  const dismiss = useCallback((id: number) => {
    clearTimeout(timers.current.get(id));
    setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)));
    timers.current.set(
      id,
      setTimeout(() => {
        timers.current.delete(id);
        setToasts((current) => current.filter((toast) => toast.id !== id));
      }, LEAVE_MS),
    );
  }, []);

  const pause = useCallback((id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
  }, []);
  const resume = useCallback(
    (toast: Pick<Toast, 'id' | 'tone' | 'action'>) => {
      pause(toast.id);
      const timeout = toast.action ? null : DISMISS_AFTER_MS[toast.tone];
      if (timeout !== null)
        timers.current.set(
          toast.id,
          setTimeout(() => dismiss(toast.id), timeout),
        );
    },
    [dismiss, pause],
  );
  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      for (const timer of activeTimers.values()) clearTimeout(timer);
    };
  }, []);
  const push = useCallback(
    (tone: Tone, title: string, detail?: string, action?: ToastAction) => {
      const id = Date.now() + Math.random();
      for (const timer of timers.current.values()) clearTimeout(timer);
      timers.current.clear();
      setToasts([{ id, tone, title, detail, action }]);
      resume({ id, tone, action });
      return id;
    },
    [resume],
  );

  const api = useMemo<ToastApi>(
    () => ({
      push,
      success: (title, detail) => push('ok', title, detail),
      failure: (title, detail, action) => push('error', title, detail, action),
      dismiss,
      info: (title, detail, action) => push('info', title, detail, action),
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* aria-live so a screen reader hears the outcome of an action it triggered. */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-6 z-[9500] flex flex-col items-center gap-2 px-4"
        role="status"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            data-leaving={toast.leaving || undefined}
            onMouseEnter={() => !toast.leaving && pause(toast.id)}
            onMouseLeave={(event) => {
              if (!toast.leaving && !event.currentTarget.contains(document.activeElement)) resume(toast);
            }}
            onFocus={() => !toast.leaving && pause(toast.id)}
            onBlur={(event) => {
              if (
                !toast.leaving &&
                !event.currentTarget.contains(event.relatedTarget) &&
                !event.currentTarget.matches(':hover')
              )
                resume(toast);
            }}
            className="lc-toast pointer-events-auto flex max-w-[min(520px,100%)] items-center gap-3 rounded-2xl border border-hairline bg-white py-1.5 pl-4 pr-1.5 shadow-float"
          >
            {toast.tone === 'error' ? (
              <CircleAlert size={20} aria-hidden className="shrink-0 text-state-rejected" />
            ) : <span
              aria-hidden
              className={cn(
                // The rule on the leading edge carries the tone, and the title says it in words: state
                // is never colour alone.
                'h-2.5 w-2.5 shrink-0 rounded-full',
                TONE_STYLE[toast.tone].dot,
              )}
            />}
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-semibold text-ink">{toast.title}</div>
              {toast.detail ? (
                <div className="mt-1 text-[12.5px] leading-snug text-ink-dim">{toast.detail}</div>
              ) : null}
            </div>
            {toast.action && (
              <button type="button" className="lc-toast-action" onClick={toast.action.run}>
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              className="grid size-10 shrink-0 place-items-center rounded-xl text-ink-dim transition-colors duration-150 hover:bg-veil-6 hover:text-ink"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        ))}
        <ConnectionNotice />
      </div>
    </ToastContext.Provider>
  );
}

/** Stands in where no provider is mounted, such as a page drawn in a test. One object, so effects stay quiet. */
const SILENT: ToastApi = {
  push: () => undefined,
  success: () => undefined,
  failure: () => 0,
  dismiss: () => undefined,
  info: () => 0,
};

/** Access to the toast queue. */
export function useToast(): ToastApi {
  return useContext(ToastContext) ?? SILENT;
}
