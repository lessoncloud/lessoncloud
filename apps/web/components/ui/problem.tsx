'use client';
import { CircleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { OrbitMark } from '../orbit-loader';
import { useToast } from '../toast';

/**
 * The three ways LessonCloud says something went wrong. Pick by what failed:
 *
 *   LoadProblem    something couldn't load: shown in its place, with Try again
 *   ActionProblem  a click or a save failed: a message floats over the page, so nothing moves
 *   InlineProblem  a form needs a correction: one line beside its button, and inside open dialogs
 *
 * A lost connection is announced once for the whole site by connection-notice.tsx.
 */
export function InlineProblem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="alert" className={cn('lc-problem', className)}>
      <CircleAlert size={18} aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function LoadProblem({
  title,
  detail,
  error,
  retry,
  pending = false,
  actions,
  heading = false,
  compact = false,
  className,
}: {
  /** What is missing, e.g. "Your teams didn’t load". */
  title: string;
  /** Replaces the words taken from `error`. */
  detail?: ReactNode;
  error?: unknown;
  retry?: () => void;
  pending?: boolean;
  /** Other ways on, beside Try again. */
  actions?: ReactNode;
  /** The whole page failed, so the title is its heading. */
  heading?: boolean;
  /** For menus, side panels and small cards. */
  compact?: boolean;
  className?: string;
}) {
  const Title = heading ? 'h1' : 'p';
  const words = detail ?? (error as Error | undefined)?.message ?? 'Something got in the way. Try again in a moment.';
  return (
    <section className={cn('lc-load-problem', className)} data-compact={compact || undefined} aria-busy={pending}>
      <OrbitMark size={compact ? 40 : 72} settled={!pending} intro={false} />
      <div role="alert">
        <Title className="lc-load-problem-title">{title}</Title>
        <p>{words}</p>
      </div>
      {(retry || actions) && (
        <div className="lc-load-problem-actions">
          {retry && (
            <button type="button" disabled={pending} onClick={retry}>
              {pending ? 'Trying again…' : 'Try again'}
            </button>
          )}
          {actions}
        </div>
      )}
    </section>
  );
}

/** Floats over the page and goes when the problem does. Inside an open dialog, which would cover it, it sits in the dialog. */
export function ActionProblem({
  message,
  action,
}: {
  message: string;
  action?: { label: string; run: () => void } | undefined;
}) {
  const { failure, dismiss } = useToast();
  const place = useRef<HTMLSpanElement>(null);
  const [inDialog, setInDialog] = useState(false);
  const latest = useRef(action);
  const label = action?.label;
  useEffect(() => {
    latest.current = action;
  });
  useEffect(() => {
    if (place.current?.closest('dialog')) {
      setInDialog(true);
      return;
    }
    const id = failure(message, undefined, label ? { label, run: () => latest.current?.run() } : undefined);
    return () => dismiss(id);
  }, [message, label, failure, dismiss]);
  if (!inDialog) return <span ref={place} hidden />;
  return (
    <InlineProblem>
      {message}{' '}
      {action && (
        <button type="button" onClick={action.run}>
          {action.label}
        </button>
      )}
    </InlineProblem>
  );
}
