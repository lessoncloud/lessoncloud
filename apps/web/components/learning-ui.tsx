'use client';
import { CardsSkeleton } from './skeletons';
import Link from 'next/link';
import { InlineProblem, LoadProblem } from './ui/problem';
import type { ReactNode } from 'react';
export const control =
  'min-h-11 rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50';
export const action =
  control +
  ' inline-flex items-center justify-center gap-2 whitespace-nowrap hover:bg-surface-raised font-semibold transition-colors disabled:cursor-not-allowed';
/** The one main action of a page section: the same control, filled with the brand colour. */
export const primaryAction = action + ' !border-brand !bg-brand !text-white hover:!bg-[#3730a3]';
export function LearningLayout({
  title,
  description,
  children,
  playground = false,
  hideHeading = false,
}: {
  title: string;
  description: string;
  children: ReactNode;
  playground?: boolean;
  hideHeading?: boolean;
}) {
  return (
    <div className={playground ? 'lesson-playground-page' : 'learning-page'}>
      {!playground && !hideHeading && (
        <header className="learning-page-heading">
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="max-w-2xl leading-relaxed text-ink-dim">{description}</p>
        </header>
      )}
      {children}
    </div>
  );
}
export function LoadFailure({
  resource,
  error,
  retry,
  pending,
  back,
  href,
}: {
  resource: string;
  error?: unknown;
  retry: () => void;
  pending: boolean;
  back: string;
  href: string;
}) {
  return (
    <LoadProblem
      heading
      title={`Couldn’t open ${resource}`}
      detail={error ? undefined : 'Try again, or check that you still have access.'}
      error={error}
      retry={retry}
      pending={pending}
      actions={<Link href={href}>{back}</Link>}
    />
  );
}
export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  if (error) return <InlineProblem>{children}</InlineProblem>;
  return (
    <div role="status" className="rounded-lg border border-hairline p-4 text-sm leading-relaxed text-ink-dim">
      {children}
    </div>
  );
}
export function Panel({ children }: { children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border border-hairline bg-surface p-5">
      {children}
    </section>
  );
}

/** Reserve the shape of a list while loading; announce only its descriptive label. */
export function ListLoading({ label }: { label: string }) {
  return <CardsSkeleton label={label} />;
}
