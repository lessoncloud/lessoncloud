import { Suspense } from 'react';
import Catalog from '../../learn/discover/catalog';

export default function ExperienceGalleryPage() {
  return (
    <div className="min-h-full bg-[#f8f9fc] text-ink">
      <Suspense fallback={<p role="status" className="p-10 text-center">Loading experiences…</p>}>
        <Catalog experiences />
      </Suspense>
    </div>
  );
}
