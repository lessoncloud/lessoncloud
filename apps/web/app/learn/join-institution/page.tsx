'use client';
import { NewPasswordField } from '../../../components/new-password-field';
import Link from 'next/link';
import { Wordmark } from '../../../components/market-shell';
import { useClientReady } from '../../../lib/use-client-ready';
import { useEffect, useState } from 'react';
import { apiFetch } from '../../../lib/api';
import { primaryAction, control, Notice } from '../../../components/learning-ui';
export default function Page() {
  const ready = useClientReady();
  const [token, setToken] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    setToken(new URLSearchParams(location.search).get('token') ?? '');
  }, []);
  return (
    <main id="main" className="agent-workspace agent-onboarding">
      <div className="agent-onboarding-card">
        <Link href="/" className="w-fit">
          <Wordmark />
        </Link>
        <h1 className="text-3xl font-semibold">Join your institution</h1>
        <p className="text-ink-dim">
          Use the private invitation your institution sent you. This grants only the role specified
          in that invitation.
        </p>
        <form
          method="post"
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            const f = new FormData(e.currentTarget);
            try {
              await apiFetch('/auth/invite/accept', {
                method: 'POST',
                body: { token, fullName: f.get('fullName'), password: f.get('password') },
              });
              location.assign('/console/learn/institution');
            } catch (e) {
              setError((e as Error).message);
              setBusy(false);
            }
          }}
        >
          <label className="grid gap-2">
            Invitation token
            <input
              disabled={!ready || busy}
              className={control}
              value={token}
              minLength={20}
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              required
              onChange={(e) => setToken(e.target.value)}
            />
          </label>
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
          <NewPasswordField disabled={!ready || busy} />
          {error && <Notice error>{error}</Notice>}
          <button className={primaryAction} disabled={busy || !ready}>
            {busy ? 'Joining…' : 'Accept invitation'}
          </button>
        </form>
      </div>
    </main>
  );
}
