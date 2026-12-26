import Link from 'next/link';
import type { ReactNode } from 'react';

import { LESSONCLOUD_ORIGIN } from '@/lib/catalog';

export function AcademyShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-hairline">
        <nav
          className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-4"
          aria-label="Academy"
        >
          <Link href="/" className="flex items-center gap-2 font-semibold text-ink">
            <img src="/logo/lessoncloud-icon.svg" alt="" width={28} height={28} />
            <span>LessonCloud Academy</span>
          </Link>
          <div className="flex flex-wrap items-center gap-4 text-sm text-ink-dim">
            <Link href="/paths" className="hover:text-ink">
              Learning path
            </Link>
            <Link href="/docs" className="hover:text-ink">
              Docs
            </Link>
            <a href={LESSONCLOUD_ORIGIN} className="hover:text-ink">
              LessonCloud
            </a>
          </div>
        </nav>
      </header>
      <main id="main" className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-5 py-10">
        {children}
      </main>
      <footer className="border-t border-hairline">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-ink-dim">
          <span>academy.lessoncloud.app</span>
          <span>Level 1 Explorer · later names pending</span>
        </div>
      </footer>
    </div>
  );
}
