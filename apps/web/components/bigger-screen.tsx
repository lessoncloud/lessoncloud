'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MonitorSmartphone } from 'lucide-react';
import { action, primaryAction } from './learning-ui';

/** Shown instead of an editor on a phone. Viewers work there; editors need room for their tools. */
export function BiggerScreen({
  tool,
  cover = false,
  onView,
  href,
  back,
  children,
}: {
  tool: string;
  /** Lies over an editor that is still open underneath. */
  cover?: boolean;
  /** Opens what this editor holds in the viewer. */
  onView?: () => void;
  href?: string;
  back?: string;
  children?: ReactNode;
}) {
  const page = (
    <section
      aria-labelledby="bigger-screen"
      className={`grid place-items-center bg-[#f8f9fc] p-6 text-center text-ink ${
        cover ? 'fixed inset-0 z-[110] overflow-y-auto' : 'min-h-[calc(100dvh-4rem)]'
      }`}
    >
      <div className="max-w-sm">
        <span
          className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-brand text-white"
          aria-hidden
        >
          <MonitorSmartphone size={30} strokeWidth={1.6} />
        </span>
        <h1 id="bigger-screen" className="text-balance text-2xl font-bold">
          {tool} needs a bigger screen
        </h1>
        <p className="mt-3 text-balance leading-relaxed text-ink-dim">
          {children ??
            'Please open it on a laptop, PC or tablet. On your phone, you can still view and explore in 3D.'}
        </p>
        {(onView || href) && (
          <div className="mt-6 flex flex-col items-stretch gap-3">
            {onView && (
              <button type="button" className={`${primaryAction} justify-center`} onClick={onView}>
                View it in 3D
              </button>
            )}
            {href && (
              <Link className={`${onView ? action : primaryAction} justify-center`} href={href}>
                {back}
              </Link>
            )}
          </div>
        )}
      </div>
    </section>
  );
  // On the body, so no style or stacking of the editor underneath reaches it.
  return cover ? createPortal(page, document.body) : page;
}
