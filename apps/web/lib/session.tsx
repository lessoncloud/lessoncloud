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

import type { Permission, Role } from '@lessoncloud/types';

import { apiFetch, refreshSession } from './api';
import { forgetKeptModels, setModelCacheOwner } from './model-browser-cache';
import { reshuffleQuickstarts } from './quickstarts';
import { safeNextPath } from './safe-next-path';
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

/**
 * A copy of the last `/auth/me` answer, kept in the browser so a page load can draw the workspace at
 * once instead of waiting on the database. It only decides what the menu shows: the API checks the
 * real roles and permissions on every request, and the copy is replaced by a fresh answer within a
 * moment of loading. Signing in, signing out and an ended session all clear it.
 */
const SESSION_CACHE_KEY = 'lc-session-cache';
/** Set when someone closes the question about browser notifications; the next sign-in asks again. */
export const NOTIFY_LATER_KEY = 'lc-notify-later';
/** Other per-person copies that must go with the session (the Pioneer status). */
const PERSONAL_CACHE_KEYS = [SESSION_CACHE_KEY, 'lc-pioneer-cache', NOTIFY_LATER_KEY];

export function forgetCachedSession(): void {
  reshuffleQuickstarts();
  void forgetKeptModels();
  try {
    for (const key of PERSONAL_CACHE_KEYS) localStorage.removeItem(key);
  } catch {
    // Storage can be blocked (private mode); there is then nothing to forget.
  }
}

/** Start with a fresh query client so an anonymous /auth/me response cannot win after signup. */
export function openNewWorkspace(next: string) {
  forgetCachedSession();
  try {
    localStorage.setItem('void-workspace-mode', 'learning');
  } catch {
    // Cookies are sufficient for sign-in even when browser storage is unavailable.
  }
  window.location.replace(safeNextPath(next));
}

function readCachedSession(): SessionView | null {
  try {
    const raw = localStorage.getItem(SESSION_CACHE_KEY);
    return raw ? (JSON.parse(raw) as SessionView) : null;
  } catch {
    return null;
  }
}

/** Rotate well inside the 15-minute access-token lifetime. */
const KEEP_ALIVE_MS = 10 * 60_000;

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
  /** Allows the outer root provider to pause while `/workspace` mounts its own required provider. */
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

  // While drawing, not in an effect: a model inside the page may start loading before effects here run.
  if (typeof window !== 'undefined') setModelCacheOwner(query.data?.user.id ?? null);

  // Draw the workspace from the saved copy straight away; the query above confirms it meanwhile.
  useEffect(() => {
    if (!requireAuth || !enabled || initialSession) return;
    if (queryClient.getQueryData(['session'])) return;
    const cached = readCachedSession();
    if (cached) queryClient.setQueryData(['session'], cached, { updatedAt: 0 });
  }, [requireAuth, enabled, initialSession, queryClient]);

  // Keep the copy current, and drop it as soon as the session is known to be over.
  useEffect(() => {
    if (!requireAuth) return;
    if (query.data) {
      try {
        localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(query.data));
      } catch {
        // Full or blocked storage only costs the instant start next time.
      }
    } else if ((query.error as { status?: number } | null)?.status === 401) forgetCachedSession();
  }, [requireAuth, query.data, query.error]);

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

  /**
   * Keep-alive. The access cookie dies with its fifteen-minute token, and a server-rendered
   * navigation into /workspace that arrives without it bounces through the sign-in screen — which
   * reads to the user as "it logged me out". Rotating ahead of expiry while a signed-in tab is
   * open (and as soon as a backgrounded tab comes back) means that bounce never happens.
   */
  const signedIn = Boolean(query.data) && query.data?.authMethod === 'jwt';
  useEffect(() => {
    if (!enabled || !signedIn) return;
    // Page loads do not know when the token was minted, so the first rotation comes early.
    let lastRefresh = Date.now() - KEEP_ALIVE_MS / 2;
    const keepAlive = async () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastRefresh < KEEP_ALIVE_MS) return;
      lastRefresh = Date.now();
      let ok = false;
      try {
        ok = await refreshSession();
      } catch {
        // Couldn't be checked (an outage): try again in a minute instead of a full interval.
        lastRefresh = Date.now() - KEEP_ALIVE_MS + 60_000;
        return;
      }
      if (!ok && requireAuth) void query.refetch();
    };
    const timer = window.setInterval(() => void keepAlive(), 60_000);
    const onVisible = () => void keepAlive();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [enabled, signedIn, requireAuth]);

  const memberships = optimisticMemberships ?? query.data?.user.tenants ?? [];

  const value: SessionContextValue = {
    session: query.data ?? undefined,
    memberships,
    // A public page can cache null. React Query treats its first required check as a refetch.
    isLoading: query.isLoading || (requireAuth && query.data === null && query.isFetching),
    error: query.error,
    can: (permission) => query.data?.user.permissions.includes(permission) ?? false,
    hasRole: (role) => query.data?.user.roles.includes(role) ?? false,
    async signOut() {
      await apiFetch('/auth/logout', { method: 'POST', skipRefresh: true });
      forgetCachedSession();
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
      await queryClient.cancelQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
      await query.refetch();
      optimisticMemberships = null;
    },
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** Remembers the workspace list a login returned, so the switcher can render immediately. */
export function rememberMemberships(memberships: readonly Membership[]): void {
  // A new sign-in: never draw the previous person's saved workspace.
  forgetCachedSession();
  optimisticMemberships = memberships;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside <SessionProvider>');
  return context;
}
