/**
 * LessonCloud logo (design: public/logo/FocusOrbit.dc.html). Every file lives in public/logo/:
 *   icon      app-icon tile            lessoncloud-icon(.svg|-dark.svg)
 *   mark      orb only, transparent    lessoncloud-mark(-dark|-black|-white).svg
 *   wordmark  "less·o·ncloud"          lessoncloud-wordmark(-dark|-black|-white).svg
 * `animated` plays the orbit (ring draws in, planet pops, moon circles behind and in front of the
 * planet). It falls back to the still mark when the visitor prefers reduced motion.
 */
export type BrandTone = 'light' | 'dark';

const FILES = {
  icon: { light: '/logo/lessoncloud-icon.svg', dark: '/logo/lessoncloud-icon-dark.svg' },
  mark: { light: '/logo/lessoncloud-mark.svg', dark: '/logo/lessoncloud-mark-dark.svg' },
  animated: {
    light: '/logo/lessoncloud-mark-animated.svg',
    dark: '/logo/lessoncloud-mark-animated-dark.svg',
  },
} as const;

/** `variant` is the background the logo sits on. */
export function BrandLogo({
  variant = 'light',
  kind = 'icon',
  animated = false,
  size = 32,
  className = '',
  alt = '',
}: {
  variant?: BrandTone;
  kind?: 'icon' | 'mark';
  animated?: boolean;
  size?: number;
  className?: string;
  alt?: string;
}) {
  const still = FILES[kind][variant];
  const img = (
    <img
      src={animated ? FILES.animated[variant] : still}
      alt={alt}
      width={size}
      height={size}
      decoding="async"
      className={`brand-logo-mark ${className}`.trim()}
      style={{ width: size, height: size }}
    />
  );
  if (!animated) return img;
  return (
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcSet={FILES.mark[variant]} />
      {img}
    </picture>
  );
}

/** The full wordmark; `height` sets its size, the width follows. */
export function BrandWordmark({
  variant = 'light',
  height = 28,
  className = '',
}: {
  variant?: BrandTone | 'black' | 'white';
  height?: number;
  className?: string;
}) {
  const file = variant === 'light' ? 'lessoncloud-wordmark' : `lessoncloud-wordmark-${variant}`;
  return (
    <img
      src={`/logo/${file}.svg`}
      alt="LessonCloud"
      height={height}
      decoding="async"
      className={className}
      style={{ height, width: 'auto' }}
    />
  );
}
