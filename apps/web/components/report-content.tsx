'use client';
/** Lets anyone report a public lesson, or a simulation or 3D model behind a public link. */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Flag } from 'lucide-react';
import { NEEDS_DETAILS, REPORT_REASONS, type ReportReason } from '@lessoncloud/db/report-reasons';
import { apiFetch } from '../lib/api';
import { action, control, primaryAction } from './learning-ui';
import { InlineProblem } from './ui/problem';

export function ReportContent({
  target,
  title,
  signedIn = false,
  className = 'inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-ink-dim hover:text-ink',
}: {
  target: { lesson: string } | { code: string };
  title: string;
  /** Signed-in people hear the outcome in their notifications, so they aren't asked for an email. */
  signedIn?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} aria-label={`Report “${title}”`} onClick={() => setOpen(true)}>
        <Flag size={15} aria-hidden /> Report
      </button>
      {open && <ReportDialog target={target} title={title} signedIn={signedIn} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReportDialog({ target, title, signedIn, onClose }: { target: { lesson: string } | { code: string }; title: string; signedIn: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [state, setState] = useState<'form' | 'sending' | 'sent'>('form');
  const [error, setError] = useState('');
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  const detailed = reason !== '' && NEEDS_DETAILS.includes(reason);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setState('sending');
    setError('');
    try {
      await apiFetch('/content-reports', {
        method: 'POST',
        body: { target, reason, details: String(form.get('details') ?? ''), email: String(form.get('email') ?? '') },
      });
      setState('sent');
    } catch (e) {
      setError((e as Error).message);
      setState('form');
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(30rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-white p-6 text-left text-ink shadow-xl backdrop:bg-black/40"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id={heading} className="text-lg font-semibold">
        {state === 'sent' ? 'Thanks for your report' : `Report “${title}”`}
      </h2>
      {state === 'sent' ? (
        <div className="mt-2 grid gap-5">
          <p role="status" className="text-sm leading-relaxed text-ink-dim">
            The LessonCloud team will review it.{signedIn && ' You’ll get a notification with the outcome.'}
          </p>
          <button type="button" className={`${primaryAction} justify-self-end`} onClick={onClose}>
            Close
          </button>
        </div>
      ) : (
        <form onSubmit={send} className="mt-4 grid gap-4">
          <fieldset className="grid gap-1">
            <legend className="mb-1 text-sm font-semibold">What’s wrong?</legend>
            {Object.entries(REPORT_REASONS).map(([value, label]) => (
              <label key={value} className="flex min-h-9 items-center gap-2.5 text-sm">
                <input type="radio" name="reason" value={value} required checked={reason === value} onChange={() => setReason(value as ReportReason)} />
                {label}
              </label>
            ))}
          </fieldset>
          <label className="grid gap-1.5 text-sm font-semibold">
            {detailed ? 'Tell us more' : 'Tell us more (optional)'}
            <textarea
              name="details" rows={3} maxLength={2000} required={detailed} minLength={detailed ? 10 : undefined}
              className={`${control} font-normal`}
              placeholder={reason === 'copyright' ? 'Whose work is it, and where is the original?' : 'Which part, and what’s the problem?'}
            />
          </label>
          {!signedIn && (
            <label className="grid gap-1.5 text-sm font-semibold">
              Your email (optional)
              <input name="email" type="email" maxLength={254} autoComplete="email" className={`${control} font-normal`} />
              <span className="font-normal text-ink-dim">Only so our team can ask you about this report. The author doesn’t see who reported.</span>
            </label>
          )}
          {signedIn && <p className="text-sm text-ink-dim">The author doesn’t see who reported.</p>}
          {error && <InlineProblem>{error}</InlineProblem>}
          <div className="sticky -bottom-6 -mx-6 -mb-6 flex justify-end gap-2 bg-white px-6 pb-5 pt-3">
            <button type="button" className={action} onClick={onClose}>Cancel</button>
            <button className={primaryAction} disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send report'}</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
