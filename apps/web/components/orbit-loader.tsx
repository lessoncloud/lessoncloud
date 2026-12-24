'use client';
import { useEffect, useId, useState } from 'react';

/**
 * The LessonCloud mark as a live loading indicator. The ring, planet and moon are the logo's own
 * geometry (public/logo/lessoncloud-mark.svg), drawn inline so the loader can react to state:
 *
 *   tempo "work"   the moon orbits briskly: something is happening right now
 *   tempo "wait"   a slow orbit and a breathing planet: queued, waiting for Leo to pick it up
 *   progress 0–1   the ring fills like a progress arc while the moon keeps orbiting
 *   settled        the moon lands in its logo position and the planet pops once: done
 *
 * The moon passes behind the planet and back in front, with a short comet trail. Visitors who ask
 * for reduced motion get the still mark, with the progress arc still shown.
 */

const ORBIT = 'M70 62.99 A40 15 0 1 0 30 62.99 A40 15 0 0 0 70 62.99';
const FRONT_ARC = 'M10 50 A40 15 0 0 0 90 50';
const DEPTH_TIMES = [0, 0.139, 0.389, 0.639, 0.889, 1];
const DEPTH_SCALES = [1, 0.9, 0.79, 0.9, 1, 1];
/** The moon's orbit and its shrink as it passes behind the planet, as CSS keyframes. */
const ORBIT_KEYFRAMES = [
  '@keyframes lc-orbit { from { offset-distance: 0%; } to { offset-distance: 100%; } }',
  `@keyframes lc-orbit-depth { ${DEPTH_TIMES.map(
    (t, i) => `${(t * 100).toFixed(1)}% { scale: ${DEPTH_SCALES[i]}; }`,
  ).join(' ')} }`,
  ...[100, 35, 15].map((o) => `@keyframes lc-orbit-show-${o} { to { opacity: ${o / 100}; } }`),
].join('\n');
const TRAIL = [
  { lag: 0.05, opacity: 0.35, scale: 0.8 },
  { lag: 0.1, opacity: 0.15, scale: 0.6 },
];

export type OrbitTempo = 'work' | 'wait';

/** Shown one after another while a 3D model or viewer loads. */
export const MODEL_HINTS = [
  'Bringing the model into orbit.',
  'Drag to turn it; scroll or pinch to zoom.',
  'Numbered pins mark the parts the lesson explains.',
] as const;

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

export function OrbitMark({
  size = 40,
  tempo = 'work',
  progress,
  settled = false,
  intro = true,
  className,
}: {
  size?: number;
  tempo?: OrbitTempo;
  /** 0–1 to show determinate progress on the ring; leave out for an indeterminate loader. */
  progress?: number;
  /** The work finished: the moon comes to rest where it sits in the logo. */
  settled?: boolean;
  /** Draw the ring in and pop the planet on mount. Off for tiny inline loaders. */
  intro?: boolean;
  className?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '') + (settled ? 's' : 'm');
  const reduced = useReducedMotion();
  const moving = !reduced && !settled;
  const dur = tempo === 'wait' ? 9 : 3.2;
  intro = intro && !settled;
  const start = intro && !reduced ? 0.75 : 0;
  const ring = 'var(--lc-orbit-ring, #111827)';
  const fraction = progress === undefined ? undefined : Math.min(1, Math.max(0, progress));

  /** One moon disc: orbiting (with depth) or resting at the logo position. */
  const moon = (r: number, opts: { lag?: number; fill?: string; opacity?: number } = {}) => {
    const { lag = 0, fill = '#F97316', opacity = 1 } = opts;
    if (!moving) return <circle cx={70} cy={62.99} r={r} fill={fill} opacity={opacity} />;
    // CSS, not SVG <animate>: browsers start SVG animation clocks only once the page has
    // loaded, and a streamed page shows this loader while it is still loading.
    const begin = `${start - lag * dur}s`;
    return (
      <circle
        cx={0}
        cy={0}
        r={r}
        fill={fill}
        opacity={start > 0 ? 0 : opacity}
        style={{
          offsetPath: `path('${ORBIT}')`,
          offsetRotate: '0deg',
          animation: [
            `lc-orbit ${dur}s linear ${begin} infinite`,
            `lc-orbit-depth ${dur}s linear ${begin} infinite`,
            ...(start > 0 ? [`lc-orbit-show-${opacity * 100} 0.01s linear ${start}s forwards`] : []),
          ].join(', '),
        }}
      />
    );
  };

  /** The moon and its trail, clipped to the back or front half of the orbit. */
  const moons = (half: 'back' | 'front') => (
    <g clipPath={`url(#${id}-${half})`}>
      {moving &&
        TRAIL.map((t) => (
          <g key={t.lag}>{moon(7 * t.scale, { lag: t.lag, opacity: t.opacity })}</g>
        ))}
      {moon(7)}
    </g>
  );

  /** The gap cut around the moon in the ring and, in front, in the planet. */
  const hole = moon(10, { fill: '#000' });

  const drawIn = (el: 'ellipse' | 'path') =>
    intro && !reduced ? (
      <animate
        attributeName="stroke-dashoffset"
        from="1"
        to="0"
        dur="0.9s"
        calcMode="spline"
        keyTimes="0;1"
        keySplines="0.65 0 0.35 1"
        fill="freeze"
        key={el}
      />
    ) : null;
  const introDash = intro && !reduced ? { pathLength: 1, strokeDasharray: '1 1' } : {};
  const introOffset = intro && !reduced ? 1 : undefined;

  // With progress, the full ring is a faint track and a second ring fills on top of it.
  const track = fraction !== undefined;

  return (
    <svg
      key={settled ? 'settled' : 'moving'}
      viewBox="0 0 100 100"
      width={size}
      height={size}
      aria-hidden
      className={className}
      data-settled={settled || undefined}
    >
      <defs>
        {moving && <style>{ORBIT_KEYFRAMES}</style>}
        <clipPath id={`${id}-back`}>
          <rect x={-10} y={-10} width={120} height={60} />
        </clipPath>
        <clipPath id={`${id}-front`}>
          <rect x={-10} y={50} width={120} height={60} />
        </clipPath>
        {/* The ring is cut away around the moon, as in the logo. */}
        <mask id={`${id}-ring`} maskUnits="userSpaceOnUse" x={-20} y={-20} width={140} height={140}>
          <rect x={-20} y={-20} width={140} height={140} fill="#fff" />
          {hole}
        </mask>
        <mask
          id={`${id}-planet`}
          maskUnits="userSpaceOnUse"
          x={-20}
          y={-20}
          width={140}
          height={140}
        >
          <rect x={-20} y={-20} width={140} height={140} fill="#fff" />
          <path d={FRONT_ARC} fill="none" stroke="#000" strokeWidth={13} />
          <g clipPath={`url(#${id}-front)`}>{hole}</g>
        </mask>
      </defs>
      <g transform="rotate(-24 50 50)">
        <ellipse
          cx={50}
          cy={50}
          rx={40}
          ry={15}
          fill="none"
          stroke={ring}
          strokeOpacity={track ? 0.16 : 1}
          strokeWidth={6}
          mask={`url(#${id}-ring)`}
          {...introDash}
          strokeDashoffset={introOffset}
        >
          {drawIn('ellipse')}
        </ellipse>
        {moons('back')}
        <g mask={`url(#${id}-planet)`}>
          <g transform="translate(50 50)">
            <g>
              {tempo === 'wait' && moving && (
                <animateTransform
                  attributeName="transform"
                  type="scale"
                  values="1;1.05;1"
                  dur="2.6s"
                  repeatCount="indefinite"
                />
              )}
              <g transform={intro && !reduced ? 'scale(0)' : undefined}>
                {intro && !reduced && (
                  <animateTransform
                    attributeName="transform"
                    type="scale"
                    values="0;1.08;1"
                    keyTimes="0;0.7;1"
                    calcMode="spline"
                    keySplines="0.3 0 0.2 1;0.4 0 0.6 1"
                    begin="0.15s"
                    dur="0.6s"
                    fill="freeze"
                  />
                )}
                <g>
                  {settled && !reduced && (
                    <animateTransform
                      attributeName="transform"
                      type="scale"
                      values="1;1.14;0.97;1"
                      keyTimes="0;0.35;0.7;1"
                      dur="0.55s"
                      fill="freeze"
                    />
                  )}
                  <g transform="translate(-50 -50) rotate(24 50 50)">
                    <circle cx={50} cy={50} r={22} fill="#2563EB" />
                    <circle cx={42} cy={41} r={6} fill="#FFFFFF" fillOpacity={0.35} />
                  </g>
                </g>
              </g>
            </g>
          </g>
        </g>
        <path
          d={FRONT_ARC}
          fill="none"
          stroke={ring}
          strokeOpacity={track ? 0.16 : 1}
          strokeWidth={6}
          strokeLinecap="round"
          mask={`url(#${id}-ring)`}
          {...introDash}
          strokeDashoffset={introOffset}
        >
          {drawIn('path')}
        </path>
        {track && (
          <ellipse
            cx={50}
            cy={50}
            rx={40}
            ry={15}
            fill="none"
            stroke="#2563EB"
            strokeWidth={6}
            strokeLinecap="round"
            mask={`url(#${id}-ring)`}
            pathLength={1}
            strokeDasharray="1 1"
            style={{
              strokeDashoffset: 1 - (fraction ?? 0),
              transition: reduced ? undefined : 'stroke-dashoffset 600ms cubic-bezier(.3,0,.2,1)',
            }}
          />
        )}
        {moons('front')}
      </g>
    </svg>
  );
}

/** Rotates through a few messages while a long wait goes on. */
function useCycle(items: readonly string[], everyMs: number) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (items.length < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % items.length), everyMs);
    return () => clearInterval(timer);
  }, [items, everyMs]);
  return items[index % Math.max(items.length, 1)];
}

/**
 * A loading message with the orbiting mark.
 *
 *   inline  a small mark beside one line of text, for lists and panels
 *   block   a centred mark with a message, for a viewer or card that is still filling
 *   page    the full mark with rotating hints, for whole-page loads
 */
export function LoadingState({
  label,
  variant = 'inline',
  hints,
  tempo = 'work',
  progress,
  className = '',
}: {
  label: string;
  variant?: 'inline' | 'block' | 'page';
  /** Extra lines shown one after another under the label while the wait continues. */
  hints?: readonly string[];
  tempo?: OrbitTempo;
  progress?: number;
  className?: string;
}) {
  const hint = useCycle(hints ?? [], 3200);
  if (variant === 'inline')
    return (
      <p role="status" className={`lc-loading-inline ${className}`}>
        <OrbitMark size={22} tempo={tempo} progress={progress} intro={false} />
        <span>{label}</span>
      </p>
    );
  return (
    <div
      role="status"
      aria-live="polite"
      className={`lc-loading ${variant === 'page' ? 'lc-loading-page' : 'lc-loading-block'} ${className}`}
    >
      <OrbitMark size={variant === 'page' ? 96 : 64} tempo={tempo} progress={progress} intro={false} />
      <p className="lc-loading-label">{label}</p>
      {hint ? (
        <p key={hint} className="lc-loading-hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
