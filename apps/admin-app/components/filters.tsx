'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useRef, useTransition } from 'react';

export interface Filter { name: string; label: string; value: string; options?: { value: string; label: string }[]; type?: 'search' | 'date' }

/** Filters live in the address, so a filtered list can be bookmarked, shared and reloaded. */
export function Filters({ filters, keep = {} }: { filters: Filter[]; keep?: Record<string, string> }) {
  const router = useRouter();
  const pathname = usePathname();
  const form = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const apply = () => {
    const next = new URLSearchParams(keep);
    for (const [key, value] of new FormData(form.current!)) if (typeof value === 'string' && value.trim()) next.set(key, value.trim());
    start(() => router.push(`${pathname}${next.size ? `?${next}` : ''}`));
  };
  const used = filters.some((filter) => filter.value);
  return (
    <form
      ref={form}
      // Remount when the address changes so the fields always show the filters in use.
      key={filters.map((filter) => filter.value).join('|')}
      role="search"
      className="mb-4 flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      {filters.map((filter) => (
        <label key={filter.name} className={`grid gap-1 text-xs font-semibold text-ink-dim ${filter.type === 'search' ? 'min-w-56 flex-1' : ''}`}>
          {filter.label}
          {filter.options ? (
            <select name={filter.name} defaultValue={filter.value} className="field font-normal" onChange={apply}>
              {filter.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          ) : (
            <input name={filter.name} type={filter.type} defaultValue={filter.value} maxLength={120} className="field font-normal" onChange={filter.type === 'date' ? apply : undefined} />
          )}
        </label>
      ))}
      <button className="btn btn-plain min-h-10" disabled={pending}>{pending ? 'Loading…' : 'Search'}</button>
      {used && (
        <button type="button" className="btn btn-quiet min-h-10" onClick={() => start(() => router.push(`${pathname}${Object.keys(keep).length ? `?${new URLSearchParams(keep)}` : ''}`))}>
          Clear
        </button>
      )}
    </form>
  );
}
