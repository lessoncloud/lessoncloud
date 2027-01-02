'use client';
import { CircleAlert, X } from 'lucide-react';
import Image, { type ImageProps } from 'next/image';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { connection } from '@/lib/academy-api';
import './feedback.css';

/**
 * How Academy says something went wrong, as the main site does (apps/web/components/ui/problem.tsx):
 * a part that can't load says so in its own place, a failed click floats over the page, and a form
 * mistake sits beside its button. A lost connection is announced once, by ConnectionNotice.
 */
/** The logo, its moon in orbit while something is being tried. */
function Mark({ size, moving }: { size: number; moving: boolean }) {
  const still = '/logo/lessoncloud-mark.svg';
  return (
    <picture className="problem-mark">
      <source srcSet={still} media="(prefers-reduced-motion: reduce)" />
      <img src={moving ? '/logo/lessoncloud-mark-animated.svg' : still} alt="" width={size} height={size} />
    </picture>
  );
}

const WORDS = {
  offline: ['You’re offline', 'We’ll reconnect by ourselves.'],
  unreachable: ['Reconnecting to LessonCloud…', 'Keep this page open while we reconnect.'],
  back: ['You’re back online', ''],
} as const;

export function ConnectionNotice() {
  const state = useSyncExternalStore(connection.subscribe, connection.get, () => 'ok' as const);
  useEffect(() => {
    const check = () => void connection.check();
    window.addEventListener('online', check);
    window.addEventListener('offline', check);
    return () => {
      window.removeEventListener('online', check);
      window.removeEventListener('offline', check);
    };
  }, []);
  return (
    <div className="problem-float" role="status" aria-live="polite">
      {state !== 'ok' && (
        <div className="problem-card">
          <Mark size={34} moving={state !== 'back'} />
          <div>
            <strong>{WORDS[state][0]}</strong>
            {WORDS[state][1] && <span>{WORDS[state][1]}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export function ActionProblem({ message, close }: { message: string; close: () => void }) {
  return (
    <div className="problem-float" role="alert">
      <div className="problem-card">
        <CircleAlert size={20} aria-hidden />
        <div>
          <strong>{message}</strong>
        </div>
        <button type="button" aria-label="Dismiss" onClick={close}>
          <X size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function InlineProblem({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="problem-inline">
      <CircleAlert size={18} aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function LoadProblem({ title, children, retry, pending = false }: { title: string; children: ReactNode; retry?: () => void; pending?: boolean }) {
  return (
    <section className="problem-load" aria-busy={pending}>
      <Mark size={72} moving={pending} />
      <div role="alert">
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
      {retry && (
        <button type="button" className="action" disabled={pending} onClick={retry}>
          {pending ? 'Trying again…' : 'Try again'}
        </button>
      )}
    </section>
  );
}

/** A picture that leaves a quiet panel instead of a broken image, and tries again after an interruption. */
export function Picture({ alt, ...props }: ImageProps) {
  const [failed, fail] = useState(false);
  useEffect(() => connection.onRestored(() => fail(false)), []);
  if (!failed) return <Image alt={alt} {...props} onError={() => fail(true)} />;
  return (
    <div className="problem-picture" style={{ aspectRatio: `${props.width} / ${props.height}` }} role="img" aria-label={alt}>
      <Mark size={56} moving={false} />
    </div>
  );
}
