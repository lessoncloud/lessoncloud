'use client';
import { ActivityTracker } from './activity-tracker';

import { useClientReady } from '../lib/use-client-ready';
import { AgentWorkspaceShell } from './agent-workspace-shell';
import { SessionProvider, useSession } from '../lib/session';
import type { SessionView } from '../lib/session-types';
import { GuardianWaiting } from './guardian-waiting';
import { Splash } from './skeletons';
import { LoadProblem } from './ui/problem';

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
        <LoadProblem
          heading
          title="We couldn’t load your account"
          detail={
            status && status >= 500
              ? 'LessonCloud can’t reach its database right now. Your saved work is safe, and you are still signed in.'
              : 'Check your connection. You are still signed in, and your saved work is safe.'
          }
          retry={() => window.location.reload()}
          actions={<a href="/login">Go to sign in</a>}
        />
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
