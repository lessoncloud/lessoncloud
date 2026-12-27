'use client';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';
import type { PioneerMe } from './pioneers';
import { useSession } from './session';

/** The signed-in person's Pioneer status and teaching profile (shared by the sidebar, home and pages). */
export function usePioneer() {
  const { session } = useSession();
  return useQuery({
    queryKey: ['pioneer'],
    enabled: !!session,
    queryFn: () => apiFetch<PioneerMe>('/pioneers/me'),
    staleTime: 5 * 60_000,
    retry: false,
  });
}
