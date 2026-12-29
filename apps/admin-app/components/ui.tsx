import clsx from 'clsx';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { count } from '@/lib/format';

export function PageHead({ title, note, back, children }: { title: string; note?: ReactNode; back?: { href: string; label: string }; children?: ReactNode }) {
  return (
    <header className="mb-6">
      {back && (
        <Link href={back.href} className="link mb-2 inline-block">
          ← {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-bold">{title}</h1>
          {note && <div className="mt-1 max-w-2xl text-ink-dim">{note}</div>}
        </div>
        {children && <div className="flex flex-wrap gap-2">{children}</div>}
      </div>
    </header>
  );
}

export function Section({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('min-w-0 rounded-card border border-line bg-surface p-5', className)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const TONES = {
  good: 'bg-good-tint text-good',
  warn: 'bg-warn-tint text-warn',
  bad: 'bg-bad-tint text-bad',
  brand: 'bg-brand-tint text-brand',
  plain: 'bg-ground text-ink-dim',
};
export type Tone = keyof typeof TONES;
export function Badge({ tone = 'plain', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={clsx('inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold', TONES[tone])}>{children}</span>;
}

const STATUS: Record<string, [Tone, string]> = {
  active: ['good', 'Active'],
  suspended: ['bad', 'Suspended'],
  invited: ['warn', 'Invited'],
  queued: ['warn', 'Waiting'],
  delayed: ['warn', 'Delayed'],
  completed: ['good', 'Completed'],
  failed: ['bad', 'Failed'],
};
export function Status({ value, running }: { value: string; running?: boolean }) {
  if (running && value === 'active') return <Badge tone="brand">Running</Badge>;
  const [tone, label] = STATUS[value] ?? ['plain', value];
  return <Badge tone={tone}>{label}</Badge>;
}

const ROLES: Record<string, string> = {
  TenantAdmin: 'Institution admin',
  SuperAdmin: 'Super admin',
  Creator: 'Teacher',
  Assessor: 'Reviewer',
  Developer: 'Developer',
  Viewer: 'Viewer',
  Learner: 'Learner',
};
export const roleName = (role: string | null) => (role ? (ROLES[role] ?? role) : 'No role');

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[max-content_1fr]">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-ink-dim">{label}</dt>
          <dd className="-mt-2 min-w-0 break-words font-semibold sm:mt-0">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-card border border-line bg-surface px-6 py-12 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-ink-dim">{children}</div>}
    </div>
  );
}

export function Notice({ tone = 'warn', children }: { tone?: 'warn' | 'bad' | 'good'; children: ReactNode }) {
  return <div role={tone === 'bad' ? 'alert' : undefined} className={clsx('rounded-control px-4 py-3', TONES[tone])}>{children}</div>;
}

export function Pages({ page, pages, total, noun, search, path }: { page: number; pages: number; total: number; noun: string; search: Record<string, string | string[] | undefined>; path: string }) {
  const href = (target: number) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(search)) if (typeof value === 'string' && value && key !== 'page') next.set(key, value);
    if (target > 1) next.set('page', String(target));
    return `${path}${next.size ? `?${next}` : ''}`;
  };
  return (
    <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-ink-dim">
      <p>
        {count(total)} {total === 1 ? noun : `${noun}s`}
        {pages > 1 && ` · Page ${page} of ${pages}`}
      </p>
      {pages > 1 && (
        <div className="flex gap-2">
          {page > 1 && <Link className="btn btn-plain" href={href(page - 1)}>Previous</Link>}
          {page < pages && <Link className="btn btn-plain" href={href(page + 1)}>Next</Link>}
        </div>
      )}
    </nav>
  );
}
