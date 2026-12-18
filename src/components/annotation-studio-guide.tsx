'use client';

import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, ChevronUp, CircleHelp, X } from 'lucide-react';

export type AnnotationGuideStep = {
  key: string;
  title: string;
  how: string;
  target: string;
  done: boolean;
  optional?: boolean;
  tab?: 'labels' | 'practice' | 'camera' | 'lighting' | 'animation' | 'details';
};

export function AnnotationStudioGuide({
  steps,
  skippedKeys,
  onShow,
  onSkip,
  onHide,
}: {
  steps: AnnotationGuideStep[];
  skippedKeys: string[];
  onShow: (step: AnnotationGuideStep) => void;
  onSkip: (step: AnnotationGuideStep) => void;
  onHide: () => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const skipped = useMemo(() => new Set(skippedKeys), [skippedKeys]);
  const done = (step: AnnotationGuideStep) => step.done || skipped.has(step.key);
  const next = steps.find((step) => !done(step));
  const current = selected ?? next?.key ?? null;
  const completeCount = steps.filter(done).length;
  const visible = useMemo(
    () => (showAll ? steps : steps.filter((step) => step.key === current)),
    [showAll, steps, current],
  );

  return (
    <section className="annotation-guide">
      <header className="annotation-guide-header">
        <span className="annotation-guide-icon">
          <CircleHelp size={16} />
        </span>
        <div className="annotation-guide-heading">
          <strong>Build your lesson, step by step</strong>
          <div
            className="annotation-guide-progress"
            role="progressbar"
            aria-label="Lesson setup progress"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={completeCount}
          >
            <span
              style={{ width: `${steps.length ? (completeCount / steps.length) * 100 : 0}%` }}
            />
          </div>
        </div>
        <div className="annotation-guide-actions">
          <span className="annotation-guide-count">
            {completeCount}/{steps.length}
          </span>
          <button
            type="button"
            className="annotation-icon-button"
            aria-label={collapsed ? 'Expand guide' : 'Collapse guide'}
            title={collapsed ? 'Expand' : 'Collapse'}
            onClick={() => setCollapsed((value) => !value)}
          >
            {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
          <button
            type="button"
            className="annotation-icon-button"
            aria-label="Hide guide"
            title="Hide the guide. Open it again from Guide."
            onClick={onHide}
          >
            <X size={15} />
          </button>
        </div>
      </header>
      {!collapsed && (
        <>
          <ol className="annotation-guide-steps">
            {visible.map((step) => {
              const isDone = done(step);
              const expanded = current === step.key;
              return (
                <li
                  key={step.key}
                  className={`${isDone ? 'is-done' : ''}${expanded ? ' is-current' : ''}`}
                >
                  <button
                    type="button"
                    className="annotation-guide-step-trigger"
                    aria-expanded={expanded}
                    onClick={() => setSelected(expanded ? '__none' : step.key)}
                  >
                    <span className="annotation-guide-step-number">
                      {isDone ? (
                        <Check size={14} />
                      ) : (
                        steps.findIndex((item) => item.key === step.key) + 1
                      )}
                    </span>
                    <strong>
                      {step.title}
                      {step.optional && <small> · optional</small>}
                    </strong>
                    <ChevronRight className="annotation-guide-chevron" size={14} />
                  </button>
                  {expanded && (
                    <div className="annotation-guide-step-body">
                      <p>{step.how}</p>
                      <div>
                        <button
                          type="button"
                          className="annotation-secondary-button"
                          onClick={() => onShow(step)}
                        >
                          Show me
                        </button>
                        {!isDone && step.optional && (
                          <button
                            type="button"
                            className="annotation-guide-skip"
                            onClick={() => {
                              onSkip(step);
                              setSelected(null);
                            }}
                          >
                            Skip
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <footer className="annotation-guide-footer">
            <div className="annotation-guide-dots" aria-label="Lesson steps">
              {steps.map((step, index) => (
                <button
                  key={step.key}
                  type="button"
                  aria-label={`${index + 1}. ${step.title}`}
                  aria-current={current === step.key ? 'step' : undefined}
                  className={`${done(step) ? 'is-done' : ''}${current === step.key ? ' is-current' : ''}`}
                  title={`${index + 1}. ${step.title}`}
                  onClick={() => setSelected(step.key)}
                />
              ))}
            </div>
            <button
              type="button"
              className="annotation-guide-all"
              onClick={() => setShowAll((value) => !value)}
            >
              {showAll ? 'Show one step' : `All ${steps.length} steps`}
            </button>
          </footer>
          {!next && (
            <p className="annotation-guide-complete" role="status">
              Lesson ready. Preview it before you teach.
            </p>
          )}
        </>
      )}
    </section>
  );
}
