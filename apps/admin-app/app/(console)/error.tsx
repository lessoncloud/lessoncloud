'use client';
export default function ErrorPage({ reset, error }: { reset: () => void; error: Error & { digest?: string } }) {
  return (
    <div role="alert" className="rounded-card border border-line bg-surface p-8">
      <img src="/logo/lessoncloud-mark.svg" alt="" width={48} height={48} className="mb-3" />
      <h1 className="text-xl font-bold">This page couldn’t load</h1>
      <p className="mt-1 text-ink-dim">The database didn’t answer in time or refused the request. Nothing was changed.</p>
      {error.digest && <p className="mt-2 text-xs text-ink-dim">Reference: {error.digest}</p>}
      <button type="button" className="btn btn-primary mt-4" onClick={reset}>Try again</button>
    </div>
  );
}
