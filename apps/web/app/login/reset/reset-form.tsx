'use client';
/**
 * Forgotten password: email → 6-digit code → new password. The code request answers the same way
 * whether or not the email has an account, so this page cannot be used to test which emails exist.
 */
import Link from 'next/link';
import { useState } from 'react';
import { apiFetch } from '../../../lib/api';
import { useClientReady } from '../../../lib/use-client-ready';
import { BrandLogo } from '../../../components/brand-logo';
import { NewPasswordField } from '../../../components/new-password-field';
import { control, primaryAction, Notice } from '../../../components/learning-ui';
import { TurnstileWidget, turnstileEnabled } from '../../../components/turnstile';
import {
  EmailCodeField,
  codeErrorMessage,
  useResendTimer,
} from '../../../components/email-code-field';

export function ResetPasswordForm({ next, initialEmail }: { next: string; initialEmail: string }) {
  const ready = useClientReady();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [tokenKey, setTokenKey] = useState(0);
  const [wait, setWait] = useResendTimer();
  const challengePending = turnstileEnabled && !token;

  async function requestCode() {
    setBusy(true);
    setError('');
    try {
      await apiFetch('/auth/email-code', {
        method: 'POST',
        body: { email, purpose: 'password_reset', ...(token ? { turnstileToken: token } : {}) },
      });
      setStep('code');
      setCode('');
      setWait(60);
      setInfo(`If ${email} has a LessonCloud account, we sent it a 6-digit code. It expires in 10 minutes.`);
    } catch (caught) {
      setError(codeErrorMessage(caught, setWait));
    } finally {
      setBusy(false);
      if (turnstileEnabled) setTokenKey((key) => key + 1);
    }
  }

  async function reset(newPassword: string) {
    setBusy(true);
    setError('');
    try {
      await apiFetch('/auth/password/reset', {
        method: 'POST',
        body: { email, code, newPassword },
      });
      location.assign(`/login?reset=1&next=${encodeURIComponent(next)}`);
    } catch (caught) {
      setError(codeErrorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <main id="main" className="agent-workspace agent-onboarding">
      <div className="agent-onboarding-card">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-ink-dim hover:text-ink">
          <BrandLogo variant="light" size={26} />
          <span>LessonCloud</span>
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Reset your password</h1>
        {step === 'email' ? (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void requestCode();
            }}
          >
            <p className="text-ink-dim">Enter your account email and we’ll send you a code.</p>
            <label className="grid gap-2">
              Email
              <input
                className={control}
                type="email"
                name="email"
                autoComplete="email"
                maxLength={254}
                required
                disabled={!ready || busy}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <TurnstileWidget action="password_reset" onToken={setToken} resetKey={tokenKey} />
            {error && <Notice error>{error}</Notice>}
            <button
              type="submit"
              className={primaryAction}
              disabled={!ready || busy || challengePending || wait > 0}
            >
              {busy ? 'Sending…' : wait > 0 ? `Send code (${wait}s)` : 'Send code'}
            </button>
          </form>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void reset(String(new FormData(e.currentTarget).get('password') ?? ''));
            }}
          >
            {info && <Notice>{info}</Notice>}
            <EmailCodeField value={code} onChange={setCode} disabled={busy} />
            <NewPasswordField disabled={busy} />
            {error && <Notice error>{error}</Notice>}
            <button type="submit" className={primaryAction} disabled={busy || code.length !== 6}>
              {busy ? 'Resetting…' : 'Reset password'}
            </button>
            <p className="text-sm text-ink-dim">
              No code?{' '}
              {wait > 0 ? (
                <span>You can request another in {wait}s.</span>
              ) : (
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    setError('');
                    setStep('email');
                  }}
                >
                  Send a new code
                </button>
              )}
            </p>
          </form>
        )}
        <p>
          Remembered it?{' '}
          <Link href={`/login?next=${encodeURIComponent(next)}`} className="underline">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
