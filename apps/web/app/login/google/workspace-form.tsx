'use client';
import { WorkspaceQuestions } from '../../../components/workspace-questions';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { ErrorNote } from '../../../components/ui/feedback';
import { ApiRequestError, apiFetch } from '../../../lib/api';
import { openNewWorkspace } from '../../../lib/session';
import { TermsAgreement } from '../../../components/legal/terms-agreement';

export function GoogleWorkspaceForm({ next }: { next: string }) {
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/auth/google/complete', {
        method: 'POST',
        skipRefresh: true,
        body: Object.fromEntries(new FormData(event.currentTarget)),
      });
      openNewWorkspace(next);
    } catch (caught) {
      setBusy(false);
      const apiError = caught as ApiRequestError;
      setError({
        message:
          apiError.code === 'ONBOARDING_EXPIRED'
            ? 'This Google sign-in expired. Start it again from the sign-in page.'
            : apiError.message,
        code: apiError.code,
      });
    }
  }

  return (
    <form className="mt-5 space-y-5" onSubmit={(event) => void submit(event)}>
      <WorkspaceQuestions
        disabled={busy}
        feedback={
          <>
            {error?.code === 'ONBOARDING_EXPIRED' ? null : <TermsAgreement disabled={busy} />}
            {error ? <ErrorNote message={error.message} code={error.code} /> : null}
          </>
        }
      >
        {error?.code === 'ONBOARDING_EXPIRED' ? (
          <Link
            className="block rounded-lg bg-brand px-4 py-3 text-center font-semibold text-white"
            href={`/login?next=${encodeURIComponent(next)}`}
          >
            Return to sign in
          </Link>
        ) : (
          <button
            className="inline-flex h-11 w-full items-center justify-center rounded-control border border-brand bg-brand px-4 text-[14px] font-semibold text-white shadow-heat transition-all duration-200 ease-standard hover:border-brand-warm hover:bg-brand-warm"
            type="submit"
            disabled={busy}
          >
            {busy ? 'Creating…' : 'Create account'}
          </button>
        )}
      </WorkspaceQuestions>
    </form>
  );
}
