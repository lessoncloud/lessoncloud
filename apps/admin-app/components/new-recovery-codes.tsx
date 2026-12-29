'use client';
import { useState } from 'react';
import { replaceRecoveryCodes } from '@/server/actions';
import { Modal, RecoveryCodes, useActions } from './actions';

export function NewRecoveryCodes() {
  const { perform } = useActions();
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <button
        type="button" className="btn btn-plain" disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          const result = await perform(replaceRecoveryCodes);
          setBusy(false);
          if (result.ok) setCodes(result.data?.codes ?? []);
          else setError(result.error);
        }}
      >
        {busy ? 'Working…' : 'Create new codes'}
      </button>
      {error && <p role="alert" className="mt-2 font-semibold text-bad">{error}</p>}
      <Modal open={codes.length > 0} onClose={() => setCodes([])} title="Save your new recovery codes"><RecoveryCodes codes={codes} /></Modal>
    </>
  );
}
