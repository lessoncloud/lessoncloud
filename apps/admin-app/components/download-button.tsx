'use client';
import { useState, type ReactNode } from 'react';
import type { Result } from '@/server/run';
import { useActions } from './actions';

/** Downloads a file of personal data, after `prepare` has confirmed who is asking. */
export function DownloadButton({ prepare, href, children }: { prepare: () => Promise<Result>; href: string; children: ReactNode }) {
  const { perform } = useActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <span className="inline-grid justify-items-end gap-1">
      <button
        type="button" className="btn btn-plain" disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          const result = await perform(prepare);
          setBusy(false);
          if (result.ok) window.location.assign(href);
          else setError(result.error);
        }}
      >
        {busy ? 'Working…' : children}
      </button>
      {error && <span role="alert" className="max-w-56 whitespace-normal text-xs font-semibold text-bad">{error}</span>}
    </span>
  );
}
