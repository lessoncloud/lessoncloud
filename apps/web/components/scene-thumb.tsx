'use client';
import { useState, type ReactNode } from 'react';

/**
 * A saved scene's card picture: its AI cover (simulations get one), else the screenshot saved
 * with the scene, else `fallback`.
 */
export function SceneThumb({
  sceneId,
  screenshot,
  fallback,
  className,
  version,
}: {
  sceneId: string;
  /** Changes after a new cover is drawn, so the browser fetches it again. */
  version?: number;
  screenshot?: string;
  fallback: ReactNode;
  className?: string;
}) {
  const [step, setStep] = useState<'cover' | 'screenshot' | 'none'>('cover');
  const src =
    step === 'cover'
      ? `/api/v1/thumbnails/scene/${sceneId}${version ? `?v=${version}` : ''}`
      : step === 'screenshot' && screenshot
        ? screenshot
        : null;
  if (!src) return <>{fallback}</>;
  return (
    <img
      className={className}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setStep(step === 'cover' ? 'screenshot' : 'none')}
    />
  );
}
