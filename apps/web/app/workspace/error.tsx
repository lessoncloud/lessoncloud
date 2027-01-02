'use client';
import * as React from 'react';
import { LoadProblem } from '../../components/ui/problem';

/**
 * Recovers without exposing internal exceptions. A tab left open across an update runs old code
 * against the new server, and drawing the page again would fail the same way, so this always loads
 * the page afresh: once by itself, then when asked.
 */
const RELOAD_ONCE_FOR = 5 * 60_000;
export default function AppError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  React.useEffect(() => {
    const key = `lc-reloaded:${window.location.pathname}`;
    try {
      if (Date.now() - Number(sessionStorage.getItem(key) ?? 0) < RELOAD_ONCE_FOR) return;
      sessionStorage.setItem(key, String(Date.now()));
    } catch {
      return; // Without storage it could reload forever.
    }
    window.location.reload();
  }, []);
  return (
    <LoadProblem
      heading
      title="This page didn’t open"
      detail={
        <>
          Your saved work is safe. Try again, or go back to Home.
          <small className="mt-2 block text-ink-faint">Reference {error.digest ?? 'UI.RENDER'}</small>
        </>
      }
      retry={() => window.location.reload()}
      // A plain link: a full page load, not a move within the old code.
      actions={<a href="/workspace">Back to Home</a>}
    />
  );
}
