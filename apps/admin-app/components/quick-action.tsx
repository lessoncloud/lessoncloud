'use client';
import { useState, type ReactNode } from 'react';
import type { Result } from '@/server/run';
import { useActions } from './actions';
import { Problem } from './problem';

/** For small, reversible changes that need no dialog. */
export function QuickAction({ action, input, children }: { action: (input?: unknown) => Promise<Result<unknown>>; input?: Record<string, unknown>; children: ReactNode }) {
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
          const result = await perform(() => action(input));
          setBusy(false);
          if (!result.ok) setError(result.error);
        }}
      >
        {busy ? 'Working…' : children}
      </button>
      {error && <Problem small>{error}</Problem>}
    </span>
  );
}
