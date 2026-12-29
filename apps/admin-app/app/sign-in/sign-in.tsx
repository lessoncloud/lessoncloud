'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { Fingerprint } from 'lucide-react';
import { CodeInput, RecoveryCodes } from '@/components/actions';
import { passkeysSupported, withNewPasskey, withPasskey } from '@/components/passkeys';
import {
  beginEnrollment, beginPasskeySetup, beginPasskeySignIn, finishPasskeySetupAction, finishPasskeySignInAction,
  lessoncloudSignIn, passwordSignIn, startOver, verifySignIn,
} from '@/server/auth-actions';
import type { Result } from '@/server/run';

type Stage = 'credentials' | 'enroll' | 'verify' | 'expired' | 'done';

export function SignIn({ stage, email, google, passkeys, authenticator, note, shared, localHost, webOrigin }: {
  stage: Stage;
  email: string;
  google: boolean;
  /** Whether a passkey can be used at this stage. */
  passkeys: boolean;
  authenticator: boolean;
  note: string;
  /** Email of the admin signed in on lessoncloud.app (shared cookie), or ''. */
  shared: string;
  /** The host name while developing, or ''. What is set up there doesn't work on the live portal. */
  localHost: string;
  /** lessoncloud.app, when the shared session is set up; used to renew an expired cookie. */
  webOrigin: string;
}) {
  const [setup, setSetup] = useState<{ secret: string; path: string; size: number } | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Buttons stay off until this code runs: an earlier click would be lost, and an earlier submit
  // would be the browser's own, which `method="post"` also keeps out of the address bar.
  const [ready, setReady] = useState(false);
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    setReady(true);
    setSupported(passkeysSupported());
  }, []);
  // The shared access cookie lives 15 minutes. If it has lapsed but the lessoncloud.app session is
  // still good, renew it there once and reload, so "Continue as …" can appear.
  useEffect(() => {
    if (stage !== 'credentials' || shared || !webOrigin || sessionStorage.getItem('lc-renewed')) return;
    sessionStorage.setItem('lc-renewed', '1');
    fetch(`${webOrigin}/api/v1/auth/refresh`, { method: 'POST', credentials: 'include' })
      .then((r) => r.ok && window.location.reload())
      .catch(() => undefined);
  }, [stage, shared, webOrigin]);

  async function attempt<T>(work: () => Promise<Result<T>>, done: (data: T | undefined) => void) {
    setBusy(true);
    setError('');
    try {
      const result = await work();
      if (result.ok) return done(result.data);
      setError(result.error);
    } catch {
      setError('The portal didn’t answer. Check your connection and try again.');
    }
    setBusy(false);
  }
  const submit = (handler: (form: Record<string, string>) => void) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    handler(Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>);
  };
  const usePasskey = () =>
    attempt(() => withPasskey(beginPasskeySignIn, finishPasskeySignInAction), () => window.location.assign('/'));
  const problem = error && <p role="alert" className="rounded-control bg-bad-tint px-3 py-2 font-semibold text-bad">{error}</p>;

  if (codes.length)
    return (
      <div className="grid gap-4">
        <h1 className="text-xl font-bold">Save your recovery codes</h1>
        <RecoveryCodes codes={codes} />
        <button type="button" className="btn btn-plain" onClick={() => window.location.assign('/')}>I saved them, open the portal</button>
      </div>
    );

  if (stage === 'done')
    return (
      <div className="grid gap-4">
        <h1 className="text-xl font-bold">You’re signed in</h1>
        <a href="/" className="btn btn-primary min-h-10">Open the portal</a>
      </div>
    );

  if (stage === 'credentials')
    return (
      <div className="grid gap-4">
        <div>
          <h1 className="text-xl font-bold">Sign in</h1>
          <p className="mt-1 text-ink-dim">For LessonCloud staff with admin access.</p>
        </div>
        {note && !error && <p role="status" className="rounded-control bg-ground px-3 py-2">{note}</p>}
        {problem}
        {shared && (
          <>
            <div className="grid gap-1.5">
              <button type="button" className="btn btn-primary min-h-10" disabled={!ready || busy} onClick={() => attempt(lessoncloudSignIn, () => { sessionStorage.removeItem('lc-renewed'); window.location.assign('/sign-in'); })}>
                Continue as {shared}
              </button>
              <p className="text-xs text-ink-dim">You’re signed in on LessonCloud. You’ll still be asked for your authenticator code or passkey.</p>
            </div>
            <p className="text-center text-xs text-ink-dim">or sign in with another account</p>
          </>
        )}
        <form method="post" className="grid gap-4" onSubmit={submit((form) => attempt(() => passwordSignIn(form), () => window.location.assign('/sign-in')))}>
          <label className="grid gap-1.5 font-semibold">Email<input name="email" type="email" className="field font-normal" autoComplete="username" required maxLength={254} /></label>
          <label className="grid gap-1.5 font-semibold">Password<input name="password" type="password" className="field font-normal" autoComplete="current-password" required maxLength={200} /></label>
          <button className="btn btn-primary min-h-10" disabled={!ready || busy}>{busy ? 'Checking…' : 'Continue'}</button>
        </form>
        {google && <a href="/api/auth/google/start" className="btn btn-plain min-h-10">Continue with Google</a>}
        {passkeys && supported && <button type="button" className="btn btn-plain min-h-10" disabled={!ready || busy} onClick={usePasskey}><Fingerprint size={16} aria-hidden /> Sign in with a passkey</button>}
      </div>
    );

  const verify = submit(({ code = '' }) =>
    attempt(() => verifySignIn({ code }), (data) => {
      setBusy(false);
      if (data?.recoveryCodes.length) setCodes(data.recoveryCodes);
      else window.location.assign('/');
    }),
  );
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-xl font-bold">{stage === 'verify' ? (authenticator ? 'Enter your code' : 'Confirm it’s you') : stage === 'enroll' ? 'Protect your admin access' : 'This invitation ran out'}</h1>
        <p className="mt-1 text-ink-dim">Signing in as {email}.</p>
      </div>
      {problem}
      {stage === 'expired' && <p>Admin access must be set up within 72 hours of being given. Ask another administrator to give you access again.</p>}
      {stage === 'verify' && passkeys && supported && (
        <button type="button" className={`btn min-h-10 ${authenticator ? 'btn-plain' : 'btn-primary'}`} disabled={!ready || busy} onClick={usePasskey}><Fingerprint size={16} aria-hidden /> Use a passkey</button>
      )}
      {stage === 'verify' && (
        <form method="post" className="grid gap-4" onSubmit={verify}>
          <CodeInput label={authenticator ? 'Code from your authenticator app' : 'Recovery code'} allowRecovery />
          <p className="text-xs text-ink-dim">{authenticator ? 'Lost your authenticator? Enter one of your recovery codes instead.' : 'Only needed if you can’t use your passkey.'}</p>
          <button className={`btn min-h-10 ${authenticator ? 'btn-primary' : 'btn-plain'}`} disabled={!ready || busy}>{busy ? 'Checking…' : 'Sign in'}</button>
        </form>
      )}
      {stage === 'enroll' && !setup && (
        <>
          {localHost && <p role="note" className="rounded-control bg-warn-tint px-3 py-2 text-warn">This is {localHost}. A passkey or authenticator set up here won’t work on the live portal; there you’d need one of your recovery codes. Set it up on the live portal if that’s the one you use.</p>}
          <p>Admin access needs more than a password. {passkeys && supported ? 'Choose how you’ll prove it’s you.' : 'Use an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password.'}</p>
          {passkeys && supported && (
            <div className="grid gap-1.5">
              <button type="button" className="btn btn-primary min-h-10" disabled={!ready || busy} onClick={() => attempt(() => withNewPasskey(beginPasskeySetup, finishPasskeySetupAction), (data) => { setBusy(false); setCodes(data?.recoveryCodes ?? []); })}><Fingerprint size={16} aria-hidden /> Create a passkey</button>
              <p className="text-xs text-ink-dim">Recommended. Sign in with your fingerprint, face, device PIN or a security key.</p>
            </div>
          )}
          <div className="grid gap-1.5">
          <button type="button" className={`btn min-h-10 ${passkeys && supported ? 'btn-plain' : 'btn-primary'}`} disabled={!ready || busy} onClick={() => attempt(beginEnrollment, (data) => { setSetup(data ?? null); setBusy(false); })}>
            {passkeys && supported ? 'Use an authenticator app' : 'Show my setup code'}
          </button>
          {passkeys && supported && <p className="text-xs text-ink-dim">Type a 6-digit code from your phone each time. You can add a passkey later.</p>}
          </div>
        </>
      )}
      {setup && (
        <form method="post" className="grid gap-4" onSubmit={verify}>
          <p>Scan this with your authenticator app, then enter the 6-digit code it shows.</p>
          <svg role="img" aria-label="Setup QR code" viewBox={`-4 -4 ${setup.size + 8} ${setup.size + 8}`} className="mx-auto w-52 rounded-control border border-line bg-white" shapeRendering="crispEdges"><path d={setup.path} /></svg>
          <details className="text-xs">
            <summary className="cursor-pointer text-ink-dim">Can’t scan it?</summary>
            <p className="mt-2">Enter this key in the app. Choose a time-based code.</p>
            <code className="mt-1 block select-all break-all rounded-control bg-ground p-2">{setup.secret}</code>
          </details>
          <CodeInput label="6-digit code" />
          <button className="btn btn-primary min-h-10" disabled={!ready || busy}>{busy ? 'Checking…' : 'Finish setup'}</button>
        </form>
      )}
      <form action={startOver}><button className="link">Use a different account</button></form>
    </div>
  );
}
