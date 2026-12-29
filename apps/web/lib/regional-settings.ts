'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';
import { defaults, type RegionalSettings } from './regional-options';
import { useSession } from './session';

export { defaults };

/** The person's chosen language and region, filling either gap from the browser. */
export function regionalLocale(settings: RegionalSettings) {
  return new Intl.Locale(settings.language || navigator.language, {
    region: settings.region || new Intl.Locale(navigator.language).maximize().region,
  }).toString();
}

export function regionalFormatter(settings: RegionalSettings) {
  const locale = regionalLocale(settings);
  return new Intl.DateTimeFormat(locale, {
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
    /** Numbers in the person's regional style, e.g. 200,000 or 2,00,000. */
    formatNumber: (n: number) =>
      typeof window === 'undefined'
        ? n.toLocaleString('en')
        : new Intl.NumberFormat(safeLocale(settings)).format(n),
    loading: query.isPending,
    failed: query.isError && !query.data,
    retry: () => void query.refetch(),
    saving: mutation.isPending,
    save: mutation.mutateAsync,
  };
}

function safeLocale(settings: RegionalSettings) {
  try {
    return regionalLocale(settings);
  } catch {
    return undefined;
  }
}

