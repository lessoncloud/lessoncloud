import clsx from 'clsx';
import { ArrowDown, ArrowUp } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

type Search = Record<string, string | string[] | undefined>;
const given = (search: Search) => (typeof search.sort === 'string' ? search.sort : '');

/** So that using a filter keeps the order. */
export const keepSort = (search: Search): Record<string, string> => (given(search) ? { sort: given(search) } : {});

/** A column heading that sorts the whole list, not only this page. `-name` in the address is descending; `usual` is the order without it. */
export function SortHead({ path, search, by, usual, right, children }: { path: string; search: Search; by: string; usual: string; right?: boolean; children: ReactNode }) {
  const now = given(search) || usual;
  const active = now.replace(/^-/, '') === by;
  const down = active && now.startsWith('-');
  // Text starts from A. Numbers and dates start from the largest or newest.
  const first = by === 'name' || by === 'workspace' ? by : `-${by}`;
  const target = active ? (down ? by : `-${by}`) : first;
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) if (typeof value === 'string' && value && key !== 'page' && key !== 'sort') next.set(key, value);
  if (target !== usual) next.set('sort', target);
  const Arrow = down ? ArrowDown : ArrowUp;
  return (
    <th aria-sort={active ? (down ? 'descending' : 'ascending') : undefined} className={clsx(right && 'text-right')}>
      <Link href={`${path}${next.size ? `?${next}` : ''}`} prefetch={false} scroll={false} className={clsx('inline-flex items-center gap-1 whitespace-nowrap hover:underline', active && 'text-ink')}>
        {children}
        <Arrow size={13} aria-hidden className={active ? '' : 'invisible'} />
      </Link>
    </th>
  );
}
