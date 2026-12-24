'use client';
import { Check, ChevronDown, CircleAlert, Sparkles, Square } from 'lucide-react';
import { OrbitMark } from './orbit-loader';
import { useEffect, useState } from 'react';
export interface AgentActivityStep {
  id: string;
  label: string;
  status: 'working' | 'complete' | 'failed';
  detail?: string;
  updatedAt?: string;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

export function AgentActivity({
  steps,
  status,
  compact = false,
}: {
  steps: AgentActivityStep[];
  status: string;
  compact?: boolean;
}) {
  const displaySteps = steps.filter(
    (step) =>
      !step.id.startsWith('usage-') &&
      !(
        ['tool-create_lesson', 'tool-revise_lesson'].includes(step.id) &&
        steps.some((s) => s.id === 'write')
      ) &&
      !(step.id === 'tool-generate_image' && steps.some((s) => s.id === 'image')),
  );
  const working = [...steps].reverse().find((s) => s.status === 'working'),
    complete = status === 'completed',
    failed = status === 'failed';
  const active = !['completed', 'failed', 'cancelled', 'awaiting_approval', 'expired'].includes(
    status,
  );
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);
  const expanded = userExpanded !== null ? userExpanded : active && displaySteps.length > 0;

  const [now, setNow] = useState(() => Date.now());
  const [startedAt] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);

  const firstStepTime = steps.find((s) => s.updatedAt)?.updatedAt;
  const originMs = firstStepTime ? Date.parse(firstStepTime) : startedAt;
  const elapsedMs = Math.max(0, now - originMs);
  // Leo normally takes a job within seconds. After a minute, say why nothing is happening.
  const waiting = status === 'queued' && now - startedAt > 60_000;
  const doneCount = displaySteps.filter((s) => s.status === 'complete').length;
  const totalCount = Math.max(displaySteps.length, 1);
  const progressPct = complete
    ? 100
    : Math.min(94, Math.max(12, Math.round((doneCount / totalCount) * 100)));
  const activeModels = [
    ...new Set(
      steps
        .filter((s) => s.id.startsWith('usage-') && s.detail)
        .map((s) => s.detail!.split('·')[1]?.trim())
        .filter(Boolean),
    ),
  ];

  const title =
    status === 'awaiting_approval'
      ? 'Waiting for your approval'
      : status === 'expired'
        ? 'This request stopped before it finished'
        : status === 'cancelled'
          ? 'Generation stopped'
          : failed
            ? 'The agent needs your attention'
            : complete
              ? 'Ready for your review'
              : status === 'queued'
                ? waiting
                  ? 'Waiting for the AI worker'
                  : 'Starting'
                : working?.id === 'tool-respond' || !working
                  ? 'Thinking'
                  : working.label;
  return (
    <section
      className={
        'agent-activity ai-run-progress ' +
        (compact ? 'is-compact ' : '') +
        (active && displaySteps.length > 0 ? 'is-live ' : '')
      }
      aria-label="Agent activity"
    >
      <button
        className="agent-activity-summary"
        aria-expanded={expanded}
        onClick={() => setUserExpanded(!expanded)}
      >
        <span className={'agent-activity-symbol ' + (failed ? 'has-error' : '')}>
          {failed ? (
            <CircleAlert size={18} />
          ) : status === 'cancelled' ? (
            <Square size={18} />
          ) : complete ? (
            <Check size={18} />
          ) : (
            <OrbitMark size={22} tempo={active ? 'work' : 'wait'} intro={false} />
          )}
        </span>
        <span>
          <strong>{title}</strong>
          {(!compact || waiting) && (
            <small>
              {status === 'cancelled'
                ? 'Your saved inputs remain available'
                : complete
                  ? 'Your work is saved'
                  : failed
                    ? 'Your request and material are saved'
                    : status === 'awaiting_approval'
                      ? 'Review the generation approval above to continue'
                      : status === 'expired'
                        ? 'Send it again to restart'
                        : waiting
                          ? 'It may be offline or busy. Your request is saved and will start on its own.'
                          : 'Working with your request and selected material'}
            </small>
          )}
        </span>
        {active && displaySteps.length > 0 && (
          <span className="lc-activity-live-meta" aria-hidden="true">
            <span>
              {doneCount}/{displaySteps.length}
            </span>
            <time>{formatElapsed(elapsedMs)}</time>
          </span>
        )}
        <ChevronDown className={expanded ? 'is-expanded' : ''} size={16} />
      </button>
      {active && displaySteps.length > 0 && (
        <div className="lc-activity-bar" aria-hidden="true">
          <div style={{ width: `${progressPct}%` }} />
        </div>
      )}
      {expanded && (
        <>
          {active && activeModels.length > 0 && (
            <div className="lc-activity-badges">
              <span className="lc-activity-badge">
                <Sparkles size={11} />
                {activeModels[activeModels.length - 1]}
              </span>
              <span className="lc-activity-badge is-muted">
                Saved automatically · safe to browse
              </span>
            </div>
          )}
          <ol className="agent-activity-steps" aria-live="polite">
            {(displaySteps.length
              ? displaySteps
              : [
                  {
                    id: 'queued',
                    label: failed
                      ? 'Your request could not finish'
                      : complete
                        ? 'Your work is ready'
                        : 'Request received',
                    status: failed
                      ? ('failed' as const)
                      : complete
                        ? ('complete' as const)
                        : ('working' as const),
                  },
                ]
            ).map((raw) => {
              const step = {
                ...raw,
                status:
                  status === 'cancelled' && raw.status === 'working'
                    ? 'cancelled'
                    : failed && raw.status === 'working'
                      ? 'failed'
                      : raw.status,
              };
              return (
                <li className={step.status} key={step.id}>
                  <span>
                    {step.status === 'complete' ? (
                      <Check size={13} />
                    ) : step.status === 'failed' ? (
                      <CircleAlert size={13} />
                    ) : step.status === 'cancelled' ? (
                      <Square size={13} />
                    ) : (
                      <OrbitMark size={15} intro={false} />
                    )}
                  </span>
                  <div>
                    <p>{step.label}</p>
                    {step.detail && <small>{step.detail}</small>}
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
      {expanded && steps.some((s) => s.id.startsWith('usage-')) && (
        <details className="ai-execution-details">
          <summary>Model usage</summary>
          {steps
            .filter((s) => s.id.startsWith('usage-'))
            .map((s) => (
              <p key={s.id}>{s.detail}</p>
            ))}
        </details>
      )}
    </section>
  );
}
