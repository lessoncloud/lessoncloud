'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { API_PUBLIC_BASE, MAINTENANCE_STARTED } from '../lib/api';

interface Status {
  maintenance: { message: string; expectedEnd: string | null } | null;
}
const CHECK_MS = 20_000;
/** Pages people may need to read at any time; they don't use the database. */
const ALWAYS_OPEN = ['/terms', '/privacy', '/credits'];

/**
 * Covers the site while maintenance mode is on. The page underneath stays as it is, so unsaved work is
 * still there when maintenance ends, and it opens again by itself.
 */
export function MaintenanceGate() {
  const pathname = usePathname() ?? '/';
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<Status['maintenance']>(null);
  /** Only whether it is on decides how often to look. */
  const on = !!state;
  const open = on && !ALWAYS_OPEN.includes(pathname);

  useEffect(() => {
    let current = true;
    const check = async () => {
      try {
        const response = await fetch(`${API_PUBLIC_BASE}/status`, { headers: { accept: 'application/json' } });
        if (!response.ok) return;
        const status = (await response.json()) as Status;
        if (current) setState(status.maintenance);
      } catch {
        // No answer is not maintenance; what is on screen stays.
      }
    };
    void check();
    const started = (event: Event) => setState((event as CustomEvent<NonNullable<Status['maintenance']>>).detail);
    window.addEventListener(MAINTENANCE_STARTED, started);
    const timer = on ? setInterval(() => void check(), CHECK_MS) : undefined;
    return () => {
      current = false;
      window.removeEventListener(MAINTENANCE_STARTED, started);
      clearInterval(timer);
    };
  }, [on]);

  useEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) element.showModal();
    if (!open && element?.open) element.close();
  }, [open]);

  const end = state?.expectedEnd ? new Date(state.expectedEnd) : null;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="maintenance-title"
      onCancel={(event) => event.preventDefault()}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-white p-6 text-ink outline-none"
    >
      {open && state && (
        <div className="mx-auto flex min-h-full max-w-md flex-col items-center justify-center text-center">
          <img src="/logo/lessoncloud-mark.svg" alt="" width={64} height={64} />
          <h1 id="maintenance-title" className="mt-6 text-2xl font-bold">LessonCloud is closed for maintenance</h1>
          <p className="mt-3 whitespace-pre-wrap">{state.message}</p>
          {end && end.getTime() > Date.now() && (
            <p className="mt-3 font-semibold">
              We expect to be back by {end.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.
            </p>
          )}
          <p className="mt-6 text-sm" role="status">This page opens again by itself. Keep it open if you have unsaved work.</p>
        </div>
      )}
    </dialog>
  );
}
