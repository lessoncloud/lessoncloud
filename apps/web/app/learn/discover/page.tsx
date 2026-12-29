import { Wordmark } from '../../../components/market-shell';
import Link from 'next/link';
import { Suspense } from 'react';
import { LoadingState } from '@/components/orbit-loader';
import Catalog from './catalog';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Explore 3D models and lessons | LessonCloud' };

export default function Page() {
  return (
    <main id="main" className="min-h-screen bg-[#f8f9fc] text-ink">
      <header className="border-b border-hairline bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <Link href="/">
            <Wordmark />
          </Link>
          <div className="flex items-center gap-3 text-sm font-semibold sm:gap-5">
            <Link href="/login" className="py-3">
              Sign in
            </Link>
            <Link
              href="/learn/signup"
              className="rounded-xl bg-brand px-3 py-2.5 text-white max-[365px]:hidden sm:px-4"
            >
              Get started
            </Link>
          </div>
        </div>
      </header>
      <Suspense
        fallback={
          <LoadingState variant="page" label="Loading Explore…" />
        }
      >
        <Catalog />
      </Suspense>
    </main>
  );
}
