import type { Metadata } from 'next';
import { currentSession, hasAuthenticator, lessoncloudUser, readPending } from '@/server/auth';
import { env } from '@/server/env';
import { confirmMethods, passkeysReady } from '@/server/passkeys';
import { param, type Search } from '@/server/queries';
import { SignIn } from './sign-in';

export const metadata: Metadata = { title: 'Sign in' };

const REASONS: Record<string, string> = {
  ended: 'Your session ended. Sign in again to continue.',
  idle: 'You were signed out after 30 minutes without activity.',
  'signed-out': 'You’re signed out.',
  google: 'Google sign-in didn’t work. Use a Google account that is already linked to your administrator account.',
  'google-off': 'Google sign-in isn’t set up for this portal.',
  limited: 'Too many attempts. Wait 15 minutes, then try again.',
};

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const [search, session, pending] = [await searchParams, await currentSession(), await readPending()];
  const verifying = pending?.secretCipher ? pending : null;
  const [passkeys, methods] = await Promise.all([passkeysReady(), verifying ? confirmMethods(verifying) : null]);
  const shared = !session && !pending ? await lessoncloudUser().catch(() => null) : null;
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-md rounded-card border border-line bg-surface p-7">
        <div className="mb-6 flex items-center gap-2.5">
          <img src="/logo/lessoncloud-mark.svg" alt="" width={32} height={32} />
          <span className="text-base font-bold">LessonCloud Admin</span>
        </div>
        <SignIn
          // Not a redirect: setting the session cookie re-renders this page while it is still
          // showing the new recovery codes, and a redirect would take them away unread.
          stage={!pending ? (session ? 'done' : 'credentials') : pending.enrollExpired ? 'expired' : pending.secretCipher ? 'verify' : 'enroll'}
          email={pending?.email ?? ''}
          google={!!env().google}
          passkeys={methods ? methods.passkey : passkeys}
          authenticator={hasAuthenticator(verifying?.secretCipher ?? null)}
          note={REASONS[param(search, 'reason')] ?? ''}
          shared={shared?.email ?? ''}
          localHost={env().secure ? '' : new URL(env().origin).hostname}
          webOrigin={env().lessoncloudSecret ? env().webOrigin : ''}
        />
      </div>
    </main>
  );
}
