'use client';
/**
 * What a list or panel shows while its content comes from the server: grey shapes where the content
 * will be, so nothing jumps when the data arrives. Only for content inside a page that is already
 * drawn; never for the page frame (sidebar, top bar, headings), which shows `Splash` or itself. Keep `LoadingState` (the orbiting mark) for 3D viewers and work with a duration.
 */
import type { ReactNode } from 'react';
import { BrandWordmark } from './brand-logo';
import { OrbitMark } from './orbit-loader';
import { Skeleton } from './ui/feedback';

const times = (n: number) => Array.from({ length: n }, (_, i) => i);

/** One spoken label for the whole group; the shapes are hidden from screen readers. */
function Loading({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={`lc-skeletons ${className ?? ''}`}>
      <span className="sr-only">{label}</span>
      <div aria-hidden>{children}</div>
    </div>
  );
}

function Cards({ count, grid = 'learning-lesson-grid' }: { count: number; grid?: string }) {
  return (
    <div className={grid}>
      {times(count).map((i) => (
        <div key={i} className="lc-skeleton-card">
          <Skeleton className="aspect-[16/9] w-full rounded-none" />
          <div>
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="mt-2 h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Lessons, models, simulations: anything shown as picture cards. */
export function CardsSkeleton({
  label,
  count = 6,
  grid,
}: {
  label: string;
  count?: number;
  /** The real list's grid classes, so the shapes sit exactly where the cards will. */
  grid?: string;
}) {
  return (
    <Loading label={label}>
      <Cards count={count} grid={grid} />
    </Loading>
  );
}

/** Notifications, people, files, history: an icon or face with two lines. */
export function RowsSkeleton({ label, count = 5, compact }: { label: string; count?: number; compact?: boolean }) {
  return (
    <Loading label={label}>
      {times(count).map((i) => (
        <div key={i} className="lc-skeleton-row" data-compact={compact || undefined}>
          <Skeleton className={`${compact ? 'h-6 w-6 rounded-md' : 'h-10 w-10 rounded-full'} shrink-0`} />
          <div>
            <Skeleton className={`h-3.5 ${['w-3/5', 'w-2/5', 'w-1/2'][i % 3]}`} />
            {!compact && <Skeleton className={`h-3 ${['w-4/5', 'w-3/5', 'w-2/3'][i % 3]}`} />}
          </div>
        </div>
      ))}
    </Loading>
  );
}

/** A lesson being opened: its parts at the side, then title, picture and text. */
export function LessonSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label} className="lc-skeleton-lesson">
      <div className="lc-skeleton-parts">
        {times(6).map((i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
      <div className="lc-skeleton-body">
        <Skeleton className="h-8 w-3/5" />
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="my-3 aspect-[16/8] w-full rounded-card" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    </Loading>
  );
}

/** Numbers across the top, then panels: progress, institution, Pioneers. */
export function PanelsSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label}>
      <div className="grid gap-4 sm:grid-cols-3">
        {times(3).map((i) => (
          <Skeleton key={i} className="h-24 w-full rounded-card" />
        ))}
      </div>
      <Skeleton className="mt-4 h-56 w-full rounded-card" />
      <Skeleton className="mt-4 h-40 w-full rounded-card" />
    </Loading>
  );
}

/** The first thing on screen, before anything else is known: the mark, and the name at the foot. */
export function Splash({ label = 'Opening LessonCloud…' }: { label?: string }) {
  return (
    <div role="status" className="lc-splash">
      <span className="sr-only">{label}</span>
      <OrbitMark size={104} intro={false} />
      <div aria-hidden>
        <BrandWordmark height={24} />
      </div>
    </div>
  );
}
