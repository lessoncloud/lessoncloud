'use client';
import { useEffect, useState } from 'react';
import { beginPasskeyAdd, finishPasskeyAdd } from '@/server/auth-actions';
import { useActions } from './actions';
import { passkeysSupported, withNewPasskey } from './passkeys';

export function AddPasskey() {
  const { perform } = useActions();
  const [supported, setSupported] = useState(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setSupported(passkeysSupported());
    setReady(true);
  }, []);
  if (!supported) return <span className="text-xs text-ink-dim">This browser doesn’t support passkeys.</span>;
  return (
    <span className="inline-grid justify-items-end gap-1">
      <button
        type="button" className="btn btn-plain" disabled={!ready || busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          const result = await perform(() => withNewPasskey(beginPasskeyAdd, finishPasskeyAdd));
          setBusy(false);
          if (!result.ok) setError(result.error);
        }}
      >
        {busy ? 'Working…' : 'Add a passkey'}
      </button>
      {error && <span role="alert" className="max-w-64 text-right text-xs font-semibold text-bad">{error}</span>}
    </span>
  );
}
