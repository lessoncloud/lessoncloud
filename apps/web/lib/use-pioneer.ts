'use client';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';
import type { PioneerMe } from './pioneers';
import { useSession } from './session';

/** Saved with the owner's id, so one person's chip never shows for another (cleared at sign-out too). */
const CACHE_KEY = 'lc-pioneer-cache';

function readCache(userId: string | undefined): PioneerMe | undefined {
  if (!userId || typeof window === 'undefined') return undefined;
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { userId: string; me: PioneerMe } | null;
    return saved?.userId === userId ? saved.me : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The signed-in person's Pioneer status and teaching profile (shared by the sidebar, home and pages).
 * The last answer is shown at once and refreshed in the background, so the sidebar chip doesn't pop in.
 */
export function usePioneer() {
  const { session } = useSession();
  const userId = session?.user.id;
  return useQuery({
    queryKey: ['pioneer'],
    enabled: !!session,
    queryFn: async () => {
      const me = await apiFetch<PioneerMe>('/pioneers/me');
      try {
        if (userId) localStorage.setItem(CACHE_KEY, JSON.stringify({ userId, me }));
      } catch {
        // Storage blocked or full: the chip just loads as before.
      }
      return me;
    },
    initialData: () => readCache(userId),
    initialDataUpdatedAt: 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
}
