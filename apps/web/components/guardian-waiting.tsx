'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../lib/api';
import { useSession } from '../lib/session';
import { BrandLogo } from './brand-logo';
import { action, control, Notice, primaryAction } from './learning-ui';
import { Splash } from './skeletons';

interface Mine {
  status: 'waiting' | 'given' | 'refused' | 'withdrawn';
  guardianEmail: string | null;
  emailsLeft: number;
  linkDays: number;
}

/** What a student under 18 sees instead of the app until a parent or guardian agrees. */
export function GuardianWaiting() {
  const { signOut } = useSession();
  const [mine, setMine] = useState<Mine | null>(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; error?: boolean } | null>(null);

  async function load() {
    setBusy(true);
    try {
      const next = await apiFetch<Mine>('/guardian-consent/mine');
      if (next.status === 'given') return window.location.reload();
      setMine(next);
      setEmail(next.guardianEmail ?? '');
      return next;
    } catch (error) {
      setSaid({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => void load(), []);

  async function check() {
    setSaid(null);
    if (await load()) setSaid({ text: 'No answer yet. Ask them to open our email.' });
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaid(null);
    try {
      const { sent } = await apiFetch<{ sent: boolean }>('/guardian-consent/send', { method: 'POST', body: { guardianEmail: email } });
      setMine((old) => old && { ...old, guardianEmail: email.trim().toLowerCase(), emailsLeft: old.emailsLeft - 1 });
      setSaid(sent ? { text: 'Email sent. Ask them to check their spam folder too.' } : { text: 'The email couldn’t be sent. Try again in a minute.', error: true });
    } catch (error) {
      setSaid({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  if (!mine && !said)
    return (
      <main id="main">
        <Splash label="Opening LessonCloud…" />
      </main>
    );
  const waiting = mine?.status === 'waiting';
  return (
    <main id="main" className="agent-workspace agent-onboarding">
      <div className="agent-onboarding-card">
        <span className="inline-flex items-center gap-2 text-sm text-ink-dim">
          <BrandLogo variant="light" size={26} /> LessonCloud
        </span>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {waiting ? 'Ask your parent or guardian to agree' : mine ? 'This account is closed' : 'Your account can’t be shown right now'}
        </h1>
        {waiting && (
          <>
            <p className="text-ink-dim">
              You’re under 18, so a parent or guardian needs to say yes before you can start.
              {mine.guardianEmail && (
                <>
                  {' '}
                  We asked <b className="[overflow-wrap:anywhere]">{mine.guardianEmail}</b>. The link in that email works for {mine.linkDays} days.
                </>
              )}
            </p>
            <button type="button" className={primaryAction} disabled={busy} onClick={() => void check()}>
              They’ve agreed, open my account
            </button>
            {mine.emailsLeft > 0 || !mine.guardianEmail ? (
              <form className="grid gap-2" onSubmit={(event) => void send(event)}>
                <label className="grid gap-2 text-sm">
                  No email, or the wrong address?
                  <input
                    className={control}
                    type="email"
                    aria-label="Parent’s or guardian’s email"
                    placeholder="Parent’s or guardian’s email"
                    maxLength={254}
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                <button className={action} disabled={busy}>
                  Send the email again
                </button>
              </form>
            ) : (
              <p className="text-sm text-ink-dim">
                We’ve sent as many emails as we can. Write to <a className="underline" href="mailto:support@lessoncloud.app">support@lessoncloud.app</a> if you need help.
              </p>
            )}
          </>
        )}
        {mine && !waiting && (
          <p className="text-ink-dim">
            {mine.status === 'refused' ? 'Your parent or guardian didn’t agree to you using LessonCloud.' : 'Your parent or guardian withdrew their permission.'} If they change
            their mind, they can open our email again and agree there. Questions? Write to{' '}
            <a className="underline" href="mailto:support@lessoncloud.app">support@lessoncloud.app</a>.
          </p>
        )}
        {said && (
          <div role="status">
            <Notice error={said.error}>{said.text}</Notice>
          </div>
        )}
        {!mine && (
          <button type="button" className={action} disabled={busy} onClick={() => void load()}>
            Try again
          </button>
        )}
        <button type="button" className="justify-self-start text-sm underline" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    </main>
  );
}
