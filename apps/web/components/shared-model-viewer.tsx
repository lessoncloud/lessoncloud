'use client';
/** The read-only page a model's share link opens: explore the labels, or view it in AR. */
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Smartphone } from 'lucide-react';
import type { AnnotationStudioDocument } from '@lessoncloud/types';
import { API_PUBLIC_BASE, apiFetch } from '../lib/api';
import { Wordmark } from './market-shell';
import { LazyAnnotationFrame } from './lazy-annotation-frame';
import { Notice } from './learning-ui';
import { ReportContent } from './report-content';
import { LoadingState } from './orbit-loader';
import { ArQrDialog, arPlatform, launchAr, prepareAr, sharedModelUrl } from './model-ar';
import { XRStartScreen } from './xr/xr-start';

export function SharedModelViewer({ code }: { code: string }) {
  const arRequested = useSearchParams().get('ar') === '1';
  const [arOpen, setArOpen] = useState(false),
    [arError, setArError] = useState(''),
    [launching, setLaunching] = useState(false);
  const model = useQuery({
    queryKey: ['shared-model', code],
    queryFn: () =>
      apiFetch<{ title: string; document: AnnotationStudioDocument | null }>(
        `/learning/shared-models/${encodeURIComponent(code)}`,
      ),
    retry: false,
  });
  const fileUrl = `${API_PUBLIC_BASE}/learning/shared-models/${encodeURIComponent(code)}/file`;
  const title = model.data?.document?.scene.title ?? model.data?.title ?? '3D model';
  async function viewInAr() {
    if (!arPlatform()) {
      setArOpen(true);
      return;
    }
    setLaunching(true);
    setArError('');
    try {
      await launchAr(fileUrl, title);
    } catch (e) {
      setArError((e as Error).message);
    } finally {
      setLaunching(false);
    }
  }
  // The AR code opens a start page: the model is made ready first, so one tap opens it.
  const [start, setStart] = useState<'wait' | 'ready' | 'off'>('wait');
  const open = useRef<(() => void) | null>(null);
  const opening = arRequested && !!model.data;
  useEffect(() => {
    if (!opening || !arPlatform()) return;
    let alive = true;
    prepareAr(fileUrl, title)
      .then((go) => {
        if (!alive) return;
        open.current = go;
        setStart('ready');
      })
      .catch(() => {
        if (!alive) return;
        setStart('off');
        setArError('This model couldn’t be prepared for AR. You can still explore it here.');
      });
    return () => {
      alive = false;
    };
  }, [opening, fileUrl, title]);
  return (
    <main id="main" className="shared-model">
      <header className="shared-model-header">
        <Link href="/" aria-label="LessonCloud home">
          <Wordmark />
        </Link>
        <strong>{model.data ? title : ''}</strong>
        {model.data && <ReportContent target={{ code }} title={title} />}
        <button
          type="button"
          className="shared-model-ar"
          disabled={!model.data || launching}
          onClick={() => void viewInAr()}
        >
          <Smartphone size={15} aria-hidden />
          {launching ? 'Opening AR…' : 'View in your space'}
        </button>
      </header>
      {arError && <Notice error>{arError}</Notice>}
      {opening && start !== 'off' && arPlatform() && (
        <XRStartScreen
          how={arPlatform() === 'ios' ? 'quickLook' : 'ar'}
          ready={start === 'ready'}
          onStart={() => {
            open.current?.();
            setStart('off');
          }}
          onSkip={() => setStart('off')}
        />
      )}
      <section className="shared-model-stage">
        {model.isPending ? (
          <LoadingState label="Opening the model…" />
        ) : model.error ? (
          <Notice error>
            This link doesn&apos;t work any more. Ask the person who shared it for a new one.
          </Notice>
        ) : (
          <LazyAnnotationFrame
            title={title}
            document={model.data.document}
            modelUrl={fileUrl}
            mode="play"
            onAr={() => void viewInAr()}
          />
        )}
      </section>
      {arOpen && (
        <ArQrDialog url={sharedModelUrl(code, true)} title={title} onClose={() => setArOpen(false)} />
      )}
    </main>
  );
}
