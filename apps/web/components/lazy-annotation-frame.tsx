'use client';

import { useEffect, useState, type ComponentProps } from 'react';
import { LoadingState, MODEL_HINTS } from './orbit-loader';

type Frame = typeof import('./annotation-studio-frame').AnnotationStudioFrame;

// A rejected lazy import stays rejected for that component. Start a fresh
// import on retry, keeping the lesson and any unsaved work mounted.
export function LazyAnnotationFrame(props: ComponentProps<Frame>) {
  const [FrameComponent, setFrame] = useState<Frame | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load(retries: number) {
      try {
        const { AnnotationStudioFrame } = await import('./annotation-studio-frame');
        if (!disposed) setFrame(() => AnnotationStudioFrame);
      } catch (error) {
        if (disposed) return;
        if (error instanceof Error && error.name === 'ChunkLoadError' && retries < 2) {
          timer = setTimeout(() => void load(retries + 1), retries ? 2000 : 500);
          return;
        }
        console.error('Unable to load the 3D viewer', error);
        setFailed(true);
      }
    }
    void load(0);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [attempt]);

  if (FrameComponent) return <FrameComponent {...props} />;
  if (failed) return (
    <div className="grid min-h-48 place-content-center justify-items-center gap-3 p-5 text-center">
      <p role="alert">The 3D viewer couldn’t load. You can still use the lesson.</p>
      <button type="button" className="rounded-control border border-hairline px-4 py-2"
        onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>
        Retry 3D viewer
      </button>
      <p className="text-sm text-ink-dim">If this continues, save your changes and reload the page.</p>
    </div>
  );
  return <LoadingState variant="block" label="Loading 3D viewer…" hints={MODEL_HINTS} />;
}
