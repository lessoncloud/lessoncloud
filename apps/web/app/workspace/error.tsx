'use client';
import * as React from 'react';
import { BrandLogo } from '../../components/brand-logo';
import { Button, buttonVariants } from '../../components/ui/button';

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
    <section className="dashboard-error" role="alert" aria-labelledby="dashboard-error-title">
      <BrandLogo kind="mark" size={56} />
      <h1 id="dashboard-error-title">This page couldn’t load</h1>
      <p>
        Try opening it again. If the problem continues, go back to Home and try another page.
      </p>
      <div className="learning-inline-actions">
        <Button variant="primary" onClick={() => window.location.reload()}>
          Try again
        </Button>
        {/* A plain link: a full page load, not a move within the old code. */}
        <a className={buttonVariants({ variant: 'outline' })} href="/workspace">
          Back to Home
        </a>
      </div>
      <p className="text-sm text-ink-dim">Support reference: {error.digest ?? 'UI.RENDER'}</p>
    </section>
  );
}
