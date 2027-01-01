'use client';
import { ActivityTracker } from './activity-tracker';

import { useClientReady } from '../lib/use-client-ready';
import { AgentWorkspaceShell } from './agent-workspace-shell';
import { SessionProvider, useSession } from '../lib/session';
import type { SessionView } from '../lib/session-types';
import { ErrorNote } from './ui/feedback';
import { GuardianWaiting } from './guardian-waiting';
import { Splash } from './skeletons';

type ShellProps = { children: React.ReactNode; initialPath: string };

function Shell({ children, initialPath }: ShellProps) {
  const ready = useClientReady();
  const { session, isLoading, error } = useSession();
  const status = (error as { status?: number } | null)?.status;
  // Before anything saved from an earlier visit: the account may have been closed since.
  if ((error as { code?: string } | null)?.code === 'GUARDIAN_CONSENT_REQUIRED') return <GuardianWaiting />;
  if (isLoading || status === 401)
    return (
      <main id="main">
        <Splash label="Opening LessonCloud…" />
      </main>
    );
  if (!session)
    return (
      <main id="main" className="workspace-session">
        <ErrorNote
          message="We couldn’t load your account."
          hint={
            status && status >= 500
              ? 'LessonCloud can’t reach its database right now. Your saved work is safe, and you are still signed in. Try again in a few minutes.'
              : 'Check your connection and try again.'
          }
        />
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" className="agent-pill" onClick={() => window.location.reload()}>
            Try again
          </button>
          <a href="/login" className="agent-pill">
            Go to sign in
          </a>
        </div>
      </main>
    );
  return (
    <AgentWorkspaceShell
      key={`${session.tenant.id}:${session.user.id}`}
      initialPath={ready ? undefined : initialPath}
    >
      <ActivityTracker />
      {children}
    </AgentWorkspaceShell>
  );
}

export function AppShell({
  children,
  initialSession,
  initialPath,
}: ShellProps & {
  initialSession?: SessionView | null;
}) {
  return (
    <SessionProvider initialSession={initialSession} requireAuth>
      <Shell initialPath={initialPath}>{children}</Shell>
    </SessionProvider>
  );
}
