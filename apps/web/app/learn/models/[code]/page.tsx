import { Suspense } from 'react';
import { SharedModelViewer } from '../../../../components/shared-model-viewer';

export const metadata = { title: 'View 3D model — LessonCloud', robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <Suspense>
      <SharedModelViewer code={decodeURIComponent(code)} />
    </Suspense>
  );
}
