'use client';

/**
 * Session context (SRS §6.1).
 *
 * The UI shell needs the caller's workspace, roles and permissions on every page, and the API is the
 * only authority for them (`GET /auth/me`). Roles and permissions are re-read server-side on every
 * request, so the client never caches them beyond the query's stale window — a demotion shows up as
 * a 403 and a re-render, not as a stale menu.
 *
 * `initialSession` arrives from the console layout, which has already validated the session on the
 * server. Seeding the query with it means the first paint is complete: no spinner, no second
 * round-trip, and no window in which the shell knows less than the server did.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState } from 'react';

import type { Permission, Role } from '@/lib/types';

import { apiFetch } from './api';
import type { Membership, SessionTenant, SessionView } from './session-types';

export type { Membership, SessionTenant, SessionView };

interface LoginResult {
  readonly user?: {
    readonly email: string;
    readonly activeTenantId: string;
    readonly tenants: readonly Membership[];
  };
  readonly requiresTenantSelection?: boolean;
  readonly tenants?: readonly Membership[];
}

interface SessionContextValue {
  readonly session: SessionView | undefined;
  readonly memberships: readonly Membership[];
  readonly isLoading: boolean;
  readonly error: unknown;
  can(permission: Permission): boolean;
  hasRole(role: Role): boolean;
  signOut(): Promise<void>;
  switchTenant(tenantId: string): Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/**
 * Memberships are read straight from `/auth/me` (FR-1.4) — they used to live only in module memory,
 * which meant the workspace switcher emptied itself on every page reload. The module variable now
 * covers just the seconds between a switch and the refetch that confirms it.
 */
let optimisticMemberships: readonly Membership[] | null = null;

export function SessionProvider({
  children,
  initialSession,
  requireAuth = false,
  enabled = true,
}: {
  children: React.ReactNode;
  initialSession?: SessionView | null;
  /**
   * When true (console shell), expired sessions redirect to login after a failed refresh.
   * When false (public pages / root), anonymous visitors keep browsing with `session` undefined.
   */
  requireAuth?: boolean;
  /** Allows the outer root provider to pause while `/console` mounts its own required provider. */
  enabled?: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [initialTimestamp] = useState(() => Date.now());

  const query = useQuery<SessionView | null>({
    queryKey: ['session'],
    queryFn: async () => {
      if (requireAuth) {
        // Never use ?optional=true for authenticated shells: a missing access
        // cookie would return 200 null instead of 401 and bypass silent refresh.
        return apiFetch<SessionView>('/auth/me');
      }
      return apiFetch<SessionView | null>('/auth/me?optional=true');
    },
    enabled,
    retry: false,
    // Public surfaces tolerate a missing cookie without treating it as a hard failure.
    throwOnError: false,
    // Always verify immediately on mount if an authenticated shell had no valid SSR session
    // or may have inherited a cached null from a public page.
    refetchOnMount: requireAuth && !initialSession ? 'always' : true,
    ...(initialSession
      ? { initialData: initialSession, initialDataUpdatedAt: initialTimestamp }
      : {}),
  });

  useEffect(() => {
    // When the console receives a fresh SSR session after a public page cached null,
    // seed the shared cache so the required shell never flashes or redirects.
    if (requireAuth && initialSession && queryClient.getQueryData(['session']) === null) {
      queryClient.setQueryData(['session'], initialSession);
    }
  }, [requireAuth, initialSession, queryClient]);

  /**
   * An unauthenticated visitor is sent to the sign-in screen rather than shown a broken shell.
   *
   * This is the *expired token* path only, and only when `requireAuth` is set (console). Public
   * pages mount the same provider so likes/comments can see an optional session without crashing.
   * `apiFetch` already attempted the single-flight refresh cookie exchange (FR-2.3); if `/auth/me`
   * still returns 401, the session really is over.
   */
  useEffect(() => {
    if (!requireAuth || !enabled || query.isFetching) return;
    const status = (query.error as { status?: number } | null)?.status;
    if (status === 401) {
      router.replace(
        `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
      );
    }
  }, [query.error, query.isFetching, router, requireAuth, enabled]);

  const memberships = optimisticMemberships ?? query.data?.user.tenants ?? [];

  const value: SessionContextValue = {
    session: query.data ?? undefined,
    memberships,
    isLoading: query.isLoading,
    error: query.error,
    can: (permission) => query.data?.user.permissions.includes(permission) ?? false,
    hasRole: (role) => query.data?.user.roles.includes(role) ?? false,
    async signOut() {
      await apiFetch('/auth/logout', { method: 'POST', skipRefresh: true });
      optimisticMemberships = null;
      queryClient.clear();
      router.replace('/login');
      router.refresh();
    },
    async switchTenant(tenantId) {
      const result = await apiFetch<LoginResult>('/auth/tenant', {
        method: 'POST',
        body: { tenantId },
      });
      if (result.user?.tenants) optimisticMemberships = result.user.tenants;
      await queryClient.cancelQueries({predicate:q=>q.queryKey[0]!=='session'});
      queryClient.removeQueries({predicate:q=>q.queryKey[0]!=='session'});
      await query.refetch();
      optimisticMemberships = null;
    },
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** Remembers the workspace list a login returned, so the switcher can render immediately. */
export function rememberMemberships(memberships: readonly Membership[]): void {
  optimisticMemberships = memberships;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside <SessionProvider>');
  return context;
}
