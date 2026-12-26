'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';
import { defaults, type RegionalSettings } from './regional-options';
import { useSession } from './session';

export { defaults };

export function regionalFormatter(settings: RegionalSettings) {
  const locale = new Intl.Locale(settings.language || navigator.language, {
    region: settings.region || new Intl.Locale(navigator.language).maximize().region,
  });
  return new Intl.DateTimeFormat(locale.toString(), {
    dateStyle: settings.date === 'short' || settings.date === 'long' ? settings.date : 'medium',
    timeStyle: 'short',
    timeZone: settings.zone || undefined,
    hour12: settings.clock ? settings.clock === '12' : undefined,
  });
}

const endpoint = '/auth/regional-settings';

function legacySettings(key: string) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const settings = JSON.parse(raw) as RegionalSettings;
    if (!Object.keys(defaults).every((k) => typeof settings[k as keyof RegionalSettings] === 'string'))
      return null;
    regionalFormatter(settings);
    return settings;
  } catch {
    return null;
  }
}

export function useRegionalSettings() {
  const { session } = useSession();
  const client = useQueryClient();
  const userId = session?.user.id;
  const key = 'lessoncloud:regional:' + userId;
  const queryKey = ['regional-settings', session?.tenant.id, userId];
  const readOnly = !!session?.readOnly;

  async function persist(settings: RegionalSettings, migrate = false) {
    const result = await apiFetch<RegionalSettings>(endpoint, {
      method: 'PUT', body: { userId, settings, migrate },
    });
    try {
      localStorage.removeItem(key);
    } catch {
      // The database is authoritative even if browser storage is blocked.
    }
    return result;
  }

  const query = useQuery({
    queryKey,
    enabled: !!userId,
    queryFn: async () => {
      const previous = !readOnly && legacySettings(key);
      if (previous) return persist(previous, true);
      return apiFetch<RegionalSettings>(endpoint);
    },
  });
  const mutation = useMutation({
    mutationFn: (value: RegionalSettings) => persist(value),
    onSuccess: (value) => client.setQueryData(queryKey, value),
  });
  const settings = query.data ?? defaults;
  return {
    settings, readOnly,
    formatter: typeof window !== 'undefined' && (query.data || query.isError)
      ? regionalFormatter(settings) : undefined,
    loading: query.isPending,
    failed: query.isError && !query.data,
    retry: () => void query.refetch(),
    saving: mutation.isPending,
    save: mutation.mutateAsync,
  };
}
