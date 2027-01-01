// Safe to import from either browser. Only the digest travels to the counter.
export const fields = ['campaign', 'source', 'medium', 'term', 'content'] as const;
export const destinations = ['/', '/pricing', '/contact', '/pioneers'] as const;
export const slug = /^[a-z0-9][a-z0-9_-]{0,47}$/;
export type Tags = Record<typeof fields[number], string> & { path: string };

export function campaignLink(origin: string, tags: Tags) {
  const url = new URL(tags.path, origin);
  for (const key of fields) if (tags[key]) url.searchParams.set('utm_' + key, tags[key]);
  return url.href;
}

export async function campaignKey(url: URL) {
  if (!destinations.some(path => path === url.pathname)) return;
  const parts = [url.pathname];
  for (const field of fields) {
    const values = url.searchParams.getAll('utm_' + field);
    const value = values[0]?.trim().toLowerCase() ?? '';
    if (values.length > 1 || (!value && field !== 'term' && field !== 'content') || (value && !slug.test(value))) return;
    parts.push(value);
  }
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('|')));
  return Array.from(new Uint8Array(bytes).slice(0, 12), b => b.toString(16).padStart(2, '0')).join('');
}
