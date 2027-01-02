import { ArrowUpRight, BookOpen, KeyRound, Route, Presentation } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { LESSONCLOUD_ORIGIN } from '@/lib/catalog';
import { AccountMenu } from './account-menu';
import { ConnectionNotice } from './feedback';

export function AcademyShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-hairline">
        <nav
          className="mx-auto flex w-full max-w-6xl items-center flex-wrap justify-between gap-4 px-5 py-4"
          aria-label="Academy"
        >
          <Link href="/" className="flex items-center gap-2 font-bold tracking-tight text-ink">
            <img src="/logo/lessoncloud-icon.svg" alt="" width={28} height={28} />
            <span>LessonCloud <span className="text-brand">Academy</span></span>
          </Link>
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm font-semibold sm:w-auto sm:gap-6 text-ink-dim">
            <Link href="/workshops" className="flex items-center gap-2 hover:text-brand"><Presentation size={16} className="hidden sm:block"/> Workshops</Link>
            <Link href="/paths" className="flex items-center gap-2 hover:text-brand">
              <Route size={16} className="hidden sm:block"/> Learning path
            </Link>
            <Link href="/docs" className="flex items-center gap-2 hover:text-brand">
              <BookOpen size={16} className="hidden sm:block"/> Handbook
            </Link>
            <a href={LESSONCLOUD_ORIGIN} className="hidden items-center gap-2 hover:text-brand lg:flex">
              LessonCloud <ArrowUpRight size={16}/>
            </a>
            <Link
              href="/workshops#join"
              className="flex items-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-white hover:opacity-90"
            >
              <KeyRound size={15} aria-hidden /> Join workshop
            </Link>
            <AccountMenu />
          </div>
        </nav>
      </header>
      <main id="main" className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-5 pb-14 pt-6">
        {children}
      </main>
      <footer className="border-t border-hairline">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-ink-dim">
          <Link href="/profile">My Academy profile</Link>
          <span className="flex items-center gap-2">
            <img src="/logo/lessoncloud-wordmark.svg" alt="LessonCloud" height={18} className="h-[18px] w-auto" />
            3D in Every Classroom
          </span>
        </div>
      </footer>
      <ConnectionNotice />
    </div>
  );
}
