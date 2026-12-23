'use client';
import { WorkspaceQuestions } from '../../../components/workspace-questions';
import { NewPasswordField } from '../../../components/new-password-field';
import { useClientReady } from '../../../lib/use-client-ready';
import Link from 'next/link';
import { safeNextPath } from '../../../lib/safe-next-path';
import { useState } from 'react';
import { apiFetch } from '../../../lib/api';
import { control, primaryAction, Notice } from '../../../components/learning-ui';
import { BrandLogo } from '../../../components/brand-logo';
export default function IndividualSignup() {
  const ready = useClientReady();
  const destination = ready
    ? safeNextPath(new URLSearchParams(window.location.search).get('next') ?? undefined)
    : '/console';
  const next =
    destination === '/console/learn/join' || destination.startsWith('/console/learn/join?')
      ? destination
      : '/console/learn/create';
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <main id="main" className="agent-workspace agent-onboarding">
      <div className="agent-onboarding-card">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm text-ink-dim hover:text-ink"
          >
            <BrandLogo variant="light" size={26} />
            <span>LessonCloud</span>
          </Link>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Start your own learning space
        </h1>
        <p className="text-ink-dim">
          Your personal agent, lessons and private model library. Choose how you want to use your
          space.
        </p>
        <form
          method="post"
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            const data = new FormData(e.currentTarget);
            try {
              const body = Object.fromEntries(data);
              await apiFetch('/auth/individuals', {
                method: 'POST',
                body,
              });
              localStorage.setItem('void-workspace-mode', 'learning');
              location.assign(next);
            } catch (err) {
              setError((err as Error).message);
              setBusy(false);
            }
          }}
        >
          <WorkspaceQuestions
            disabled={!ready || busy}
            account={
              <>
                <label className="grid gap-2">
                  Full name
                  <input
                    disabled={!ready || busy}
                    className={control}
                    name="fullName"
                    maxLength={120}
                    autoComplete="name"
                    required
                    minLength={2}
                  />
                </label>
                <label className="grid gap-2">
                  Email
                  <input
                    disabled={!ready || busy}
                    className={control}
                    name="email"
                    maxLength={254}
                    type="email"
                    autoComplete="email"
                    required
                  />
                </label>
                <NewPasswordField disabled={!ready || busy} />
              </>
            }
            feedback={error && <Notice error>{error}</Notice>}
          >
            <button type="submit" className={primaryAction} disabled={busy || !ready}>
              {busy ? 'Creating your space…' : 'Create account'}
            </button>
          </WorkspaceQuestions>
        </form>
        <p>
          Already registered?{' '}
          <Link href={`/login?next=${encodeURIComponent(next)}`} className="underline">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
