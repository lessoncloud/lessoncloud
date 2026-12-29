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
  const [loaded, setLoaded] = useState(false);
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
      // Fades in over the card's tint instead of appearing in strips.
      style={{ opacity: loaded ? 1 : 0, transition: 'opacity 0.25s ease-out' }}
      onLoad={() => setLoaded(true)}
      onError={() => setStep(step === 'cover' ? 'screenshot' : 'none')}
    />
  );
}
