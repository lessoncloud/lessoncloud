import { MarketFooter, MarketHeader } from '../../../components/market-shell';
import { Suspense } from 'react';
import { LoadingState } from '@/components/orbit-loader';
import Catalog from './catalog';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Explore 3D models and lessons | LessonCloud',
};

export default function Page() {
  return (
    <>
      <MarketHeader />
      <main id="main" className="min-h-screen bg-[#f8f9fc] text-ink">
        <Suspense fallback={<LoadingState variant="page" label="Loading Explore…" />}>
          <Catalog />
        </Suspense>
      </main>
      <MarketFooter />
    </>
  );
}
