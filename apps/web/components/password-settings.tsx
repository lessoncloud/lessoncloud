'use client';
/**
 * Settings → Privacy & security: change (or, for a Google-only account, add) a password. A code is
 * emailed to the account address; changing the password signs out every session.
 */
import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { NewPasswordField } from './new-password-field';
import { Notice } from './learning-ui';
import { EmailCodeField, codeErrorMessage, useResendTimer } from './email-code-field';

export function PasswordSettings({ email }: { email?: string }) {
  const [step, setStep] = useState<'idle' | 'code'>('idle');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wait, setWait] = useResendTimer();

  async function sendCode() {
    setBusy(true);
    setError('');
    try {
      await apiFetch('/auth/password/code', { method: 'POST' });
      setStep('code');
      setCode('');
      setWait(60);
    } catch (caught) {
      setError(codeErrorMessage(caught, setWait));
    } finally {
      setBusy(false);
    }
  }

  async function change(newPassword: string) {
    setBusy(true);
    setError('');
    try {
      await apiFetch('/auth/password', { method: 'PATCH', body: { code, newPassword } });
      // Every session, this one included, was signed out.
      location.assign('/login?changed=1&next=%2Fworkspace%2Fsettings%3Fsection%3Dsecurity');
    } catch (caught) {
      setError(codeErrorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <div className="learning-settings-connector">
      <h3>Password</h3>
      {step === 'idle' ? (
        <>
          <p>
            We’ll email a 6-digit code to {email ?? 'your account email'} to confirm it’s you. Changing
            your password signs you out everywhere.
          </p>
          <button type="button" disabled={busy || wait > 0} onClick={() => void sendCode()}>
            <KeyRound size={16} aria-hidden />
            {busy ? 'Sending…' : wait > 0 ? `Send code (${wait}s)` : 'Change password'}
          </button>
        </>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void change(String(new FormData(e.currentTarget).get('password') ?? ''));
          }}
        >
          <p>Enter the code we sent to {email ?? 'your email'}. It expires in 10 minutes.</p>
          <EmailCodeField value={code} onChange={setCode} disabled={busy} />
          <NewPasswordField disabled={busy} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || code.length !== 6}>
              {busy ? 'Saving…' : 'Update password'}
            </button>
            <button type="button" disabled={busy || wait > 0} onClick={() => void sendCode()}>
              {wait > 0 ? `Resend in ${wait}s` : 'Resend code'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setStep('idle');
                setError('');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && <Notice error>{error}</Notice>}
    </div>
  );
}
