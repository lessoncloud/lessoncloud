'use client';

/**
 * Client providers.
 *
 * React Query is configured for an *operations* tool: data is refetched on focus and polled
 * by the pages that show in-flight work, because job state (pin, enrich, mint, publish)
 * changes server-side while the operator is looking at the screen.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

import { MaintenanceGate } from '../components/maintenance-gate';
import { ToastProvider } from '../components/toast';
import { SessionProvider } from '../lib/session';

export function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const managesSession = pathname === '/login' || pathname?.startsWith('/workspace');
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // A 401 is an answer, not a failure to retry: it sends the user to /login.
            retry: (failureCount, error) => {
              const status = (error as { status?: number }).status ?? 0;
              if (status === 401 || status === 403 || status === 404) return false;
              return failureCount < 2;
            },
            refetchOnWindowFocus: true,
            // Every database read costs a trip to the gateway. Data shown in the last minute is
            // reused when moving between pages; saves invalidate their queries, so edits still show.
            staleTime: 60_000,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={client}>
      {/* Login restores its own session and the console mounts a required provider. */}
      <SessionProvider requireAuth={false} enabled={!managesSession}>
        <ToastProvider>{children}</ToastProvider>
        <MaintenanceGate />
      </SessionProvider>
    </QueryClientProvider>
  );
}
