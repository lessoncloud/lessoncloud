import { Suspense } from 'react';
import Catalog from '../../learn/discover/catalog';
import { LoadingState } from '@/components/orbit-loader';

export default function ExperienceGalleryPage() {
  return (
    <div className="min-h-full bg-[#f8f9fc] text-ink">
      <Suspense fallback={<LoadingState variant="page" label="Loading experiences…" />}>
        <Catalog experiences />
      </Suspense>
    </div>
  );
}
