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
import { TurnstileWidget, turnstileEnabled } from '../../../components/turnstile';
import { TermsAgreement } from '../../../components/legal/terms-agreement';
import {
  EmailCodeField,
  codeErrorMessage,
  useResendTimer,
} from '../../../components/email-code-field';
export default function IndividualSignup() {
  const ready = useClientReady();
  const destination = ready
    ? safeNextPath(new URLSearchParams(window.location.search).get('next') ?? undefined)
    : '/workspace';
  const next =
    destination === '/academy-return' || destination === '/workspace/join' || destination.startsWith('/workspace/join?')
      ? destination
      : '/workspace';
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  // Step 2: the account details wait here while the person enters the code we emailed.
  const [pending, setPending] = useState<Record<string, FormDataEntryValue> | null>(null);
  const [code, setCode] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [tokenKey, setTokenKey] = useState(0);
  const [wait, setWait] = useResendTimer();
  const challengePending = turnstileEnabled && !token;

  async function create(body: Record<string, FormDataEntryValue>, emailCode?: string) {
    await apiFetch('/auth/individuals', {
      method: 'POST',
      body: { ...body, ...(emailCode ? { emailCode } : {}) },
    });
    localStorage.setItem('void-workspace-mode', 'learning');
    location.assign(next);
  }

  /** Emails a code; with email delivery off (local development) creates the account directly. */
  async function sendCode(body: Record<string, FormDataEntryValue>) {
    const result = await apiFetch<{ sent: boolean }>('/auth/email-code', {
      method: 'POST',
      body: { email: body.email, purpose: 'signup', ...(token ? { turnstileToken: token } : {}) },
    });
    if (turnstileEnabled) setTokenKey((key) => key + 1);
    if (!result.sent) return create(body);
    setPending(body);
    setCode('');
    setWait(60);
    setBusy(false);
  }

  if (pending)
    return (
      <main id="main" className="agent-workspace agent-onboarding">
        <div className="agent-onboarding-card">
          <Link href="/" className="inline-flex items-center gap-2 text-sm text-ink-dim hover:text-ink">
            <BrandLogo variant="light" size={26} />
            <span>LessonCloud</span>
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Check your email</h1>
          <p className="text-ink-dim">
            We sent a 6-digit code to <b>{String(pending.email)}</b>. It expires in 10 minutes.
          </p>
          <form
            className="grid gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              try {
                await create(pending, code);
              } catch (err) {
                setError(codeErrorMessage(err));
                setBusy(false);
              }
            }}
          >
            <EmailCodeField value={code} onChange={setCode} disabled={busy} />
            {error && <Notice error>{error}</Notice>}
            <button type="submit" className={primaryAction} disabled={busy || code.length !== 6}>
              {busy ? 'Creating your space…' : 'Verify and create account'}
            </button>
          </form>
          <TurnstileWidget action="signup" onToken={setToken} resetKey={tokenKey} />
          <p className="text-sm text-ink-dim">
            No code?{' '}
            <button
              type="button"
              className="underline disabled:no-underline disabled:opacity-60"
              disabled={busy || wait > 0 || challengePending}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await sendCode(pending);
                } catch (err) {
                  setError(codeErrorMessage(err, setWait));
                  setBusy(false);
                }
              }}
            >
              {wait > 0 ? `Resend in ${wait}s` : 'Resend code'}
            </button>
            {' · '}
            <button type="button" className="underline" disabled={busy} onClick={() => setPending(null)}>
              Change email
            </button>
          </p>
        </div>
      </main>
    );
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
              await sendCode(Object.fromEntries(data));
            } catch (err) {
              setError(codeErrorMessage(err, setWait));
              setBusy(false);
              if (turnstileEnabled) setTokenKey((key) => key + 1);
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
            feedback={
              <>
                <TermsAgreement disabled={!ready || busy} />
                <TurnstileWidget action="signup" onToken={setToken} resetKey={tokenKey} />
                {error && <Notice error>{error}</Notice>}
              </>
            }
          >
            <button
              type="submit"
              className={primaryAction}
              disabled={busy || !ready || challengePending}
            >
              {busy ? 'Sending your code…' : 'Create account'}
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
