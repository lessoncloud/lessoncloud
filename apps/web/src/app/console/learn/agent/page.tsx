import { redirect } from 'next/navigation';

/** The learning assistant and lesson builder are one place now: Create lesson. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === 'intent') continue;
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value])
      next.append(key, item);
  }
  const search = next.toString();
  redirect(`/console/learn/create${search ? `?${search}` : ''}`);
}
