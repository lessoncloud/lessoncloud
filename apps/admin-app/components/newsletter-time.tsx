'use client';

import { useState } from 'react';
import { inIndia, mondaySlot, utcPattern } from '@lessoncloud/db/newsletter-time';
import { setNewsletterTime } from '@/server/newsletter-actions';
import { useActions } from './actions';

type Draft = { id: string; revision: number; sendAt: string };

export function NewsletterTime({ utc, draft }: { utc: string; draft?: Draft }) {
  const { perform } = useActions();
  const [value, setValue] = useState(utc);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const valid = utcPattern.test(value);
  const slot = valid && mondaySlot(new Date(draft?.sendAt ?? '2027-01-04T00:00:00Z'), value);
  const unchanged = value === utc && (!draft || (slot && slot.getTime() === Date.parse(draft.sendAt)));
  return <form className="rounded-card border border-line bg-surface p-4" onSubmit={async e => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    const result = await perform(() => setNewsletterTime({ utc: value, previous: utc, draft }));
    if (!result.ok) setError(result.error);
    setBusy(false);
  }}>
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex flex-wrap items-center gap-3 font-semibold">
        Default Monday send time (UTC)
        <input className="field w-auto" type="time" step={60} required value={value} disabled={busy}
          onChange={e => { setValue(e.target.value); setError(''); }} />
      </label>
      <output className="font-semibold text-ink" aria-live="polite">{slot ? inIndia(slot, !!draft) : 'Enter a UTC time'}</output>
      <button className="btn btn-primary sm:ml-auto" disabled={busy || !valid || !!unchanged}>
        {busy ? 'Saving…' : draft ? 'Save for draft and future issues' : 'Save default'}
      </button>
    </div>
    <p className="mt-2 text-sm text-ink-dim">{draft
      ? 'Saving changes this draft and the weekly default. Approval is still required.'
      : 'Applies to new issues. Existing issues keep their scheduled time.'}</p>
    {error && <p role="alert" className="mt-2 font-semibold text-bad">{error}</p>}
  </form>;
}
