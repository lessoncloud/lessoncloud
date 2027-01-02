import * as React from 'react';

import { cn } from '../../lib/cn';
import { CubeIcon } from './icons';

/**
 * Loading, failure and emptiness.
 *
 * There is no spinner anywhere in this product. A wheel tells a reader to wait; a skeleton in the
 * shape of the thing that is coming tells them what they are waiting for, and it is the only
 * animation in the console that runs unprompted. It is on the placeholder rather than on the content,
 * so nothing ever moves once there is something to read.
 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        'animate-shimmer rounded-control bg-[linear-gradient(90deg,var(--fc-a-4)_0%,var(--fc-a-8)_50%,var(--fc-a-4)_100%)] bg-[length:200%_100%]',
        className ?? 'h-4 w-full',
      )}
    />
  );
}

/** The first frame of a screen: a label and three lines the shape of the content that is loading. */
export function LoadingBlock({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="rounded-card border border-hairline bg-surface px-5 py-6" role="status">
      <div className="mb-4 text-[12px] font-semibold text-ink-faint">{label}</div>
      <div className="space-y-2.5">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-3/4" />
      </div>
    </div>
  );
}

/**
 * An empty state.
 *
 * The hint points at the first action rather than apologising: an empty catalogue is not a failure,
 * it is a catalogue nobody has published to yet, and the reader needs to know which of those it is.
 */
export function EmptyState({
  title,
  hint,
  action,
  className,
}: {
  title: string;
  hint: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-16 text-center', className)}>
      <CubeIcon className="text-ink-faint opacity-40" width={30} height={30} />
      <div className="mt-4 text-[17px] font-semibold tracking-[-0.015em] text-ink">{title}</div>
      <p className="mt-2 max-w-[46ch] text-[13.5px] leading-relaxed text-ink-faint">{hint}</p>
      {action === undefined ? null : (
        <div className="mt-6 flex flex-wrap justify-center gap-2">{action}</div>
      )}
    </div>
  );
}
