'use client';

import { useState, type FormEvent } from 'react';
import { LEAVING_REASONS } from '@lessoncloud/db/newsletter-email';
import { apiFetch } from '../lib/api';
import { action, control, Notice } from './learning-ui';

/** Asks why someone stopped the newsletter. They are already unsubscribed, so they can ignore it. */
export function LeavingQuestion() {
  const [reason, setReason] = useState('');
  const [state, setState] = useState<'asking' | 'saving' | 'saved' | 'failed'>('asking');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get('note') ?? '');
    setState('saving');
    try {
      await apiFetch('/newsletter/reason', { method: 'POST', body: { reason, note } });
      setState('saved');
    } catch {
      setState('failed');
    }
  }
  if (state === 'saved') return <p role="status" className="text-sm text-ink-dim">Thank you. This helps us make it better.</p>;
  return (
    <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
      <fieldset className="grid gap-1" disabled={state === 'saving'}>
        <legend className="mb-1 font-semibold">Would you tell us why?</legend>
        <p className="mb-1 text-sm text-ink-dim">Optional. You’re already unsubscribed.</p>
        {Object.entries(LEAVING_REASONS).map(([value, label]) => (
          <label key={value} className="flex min-h-10 cursor-pointer items-center gap-3 text-sm">
            <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} className="size-4 shrink-0 accent-brand" />
            {label}
          </label>
        ))}
      </fieldset>
      {reason && (
        <label className="grid gap-1 text-sm font-medium">
          Anything you’d like to add?
          <textarea name="note" rows={3} maxLength={500} className={control} disabled={state === 'saving'} />
        </label>
      )}
      {state === 'failed' && <Notice error>We couldn’t save your answer. Please try again.</Notice>}
      <button className={`${action} justify-self-start`} disabled={!reason || state === 'saving'}>{state === 'saving' ? 'Sending…' : 'Send answer'}</button>
    </form>
  );
}
