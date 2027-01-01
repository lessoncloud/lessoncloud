import { LESSONCLOUD_ORIGIN } from '@/lib/catalog';
import { pathway } from '@/lib/workshop';

export type Props = { params: Promise<{ id: string }> };
export function publicUrl(id: string) {
  const origin = process.env.NEXT_PUBLIC_ACADEMY_ORIGIN;
  const base = origin && /^https:\/\//.test(origin) ? origin : 'https://academy.lessoncloud.app';
  return new URL('/credentials/' + encodeURIComponent(id), base).href;
}

export async function loadCertificate(id: string) {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) return 'missing';
  try {
    const response = await fetch(LESSONCLOUD_ORIGIN + '/api/v1/academy/credentials/' + id, { cache: 'no-store' });
    if (response.status === 404) return 'missing';
    if (!response.ok) return 'unavailable';
    const data = await response.json();
    if (data.withdrawn) return 'withdrawn';
    if (data.pathway !== pathway) return 'missing';
    if (!data.name || typeof data.name !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.date) ||
        !Number.isFinite(Date.parse(data.date))) return 'unavailable';
    return { name: data.name, date: String(data.date) };
  } catch { return 'unavailable'; }
}
