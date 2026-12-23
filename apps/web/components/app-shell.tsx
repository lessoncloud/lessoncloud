'use client';

import { useClientReady } from '../lib/use-client-ready';
import { AgentWorkspaceShell } from './agent-workspace-shell';
import { SessionProvider, useSession } from '../lib/session';
import type { SessionView } from '../lib/session-types';
import { ErrorNote } from './ui/feedback';

type ShellProps = { children: React.ReactNode; initialPath: string };

function Shell({ children, initialPath }: ShellProps) {
  const ready = useClientReady();
  const { session, isLoading, error } = useSession();
  const status = (error as { status?: number } | null)?.status;
  if (isLoading || status === 401)
    return (
      <main id="main" className="workspace-session">
        <p role="status">Opening your workspace…</p>
      </main>
    );
  if (!session)
    return (
      <main id="main" className="workspace-session">
        <ErrorNote
          message="Your workspace could not be opened."
          hint="Check the connection and try signing in again."
        />
        <a href="/login" className="agent-pill">
          Go to sign in
        </a>
      </main>
    );
  return (
    <AgentWorkspaceShell
      key={`${session.tenant.id}:${session.user.id}`}
      initialPath={ready ? undefined : initialPath}
    >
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
