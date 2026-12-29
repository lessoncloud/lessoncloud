'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, ChevronUp, Sparkles, X } from 'lucide-react';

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
  // On a phone the open guide covers the model, so it starts folded there.
  useEffect(() => {
    if (window.matchMedia('(max-width: 760px)').matches) setCollapsed(true);
  }, []);
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const skipped = useMemo(() => new Set(skippedKeys), [skippedKeys]);
  const done = (step: AnnotationGuideStep) => step.done || skipped.has(step.key);
  const next = steps.find((step) => !done(step));
  const current = selected ?? next?.key ?? steps[0]?.key ?? null;
  const completeCount = steps.filter(done).length;
  const visible = useMemo(
    () => (showAll ? steps : steps.filter((step) => step.key === current)),
    [showAll, steps, current],
  );

  return (
    <section className="annotation-guide" aria-label="Step-by-step lesson guide">
      <header className="annotation-guide-header">
        <div className="annotation-guide-top-row">
          <span className="annotation-guide-icon" aria-hidden="true">
            <Sparkles size={15} />
          </span>
          <strong>Build your lesson</strong>
          <span className="annotation-guide-count">
            {completeCount}/{steps.length}
          </span>
          <button
            type="button"
            className="annotation-guide-tool"
            aria-label={collapsed ? 'Expand guide' : 'Collapse guide'}
            title={collapsed ? 'Expand' : 'Collapse'}
            onClick={() => setCollapsed((value) => !value)}
          >
            {collapsed ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          <button
            type="button"
            className="annotation-guide-tool"
            aria-label="Hide guide"
            title="Hide the guide (open it again from the Guide button)"
            onClick={onHide}
          >
            <X size={15} />
          </button>
        </div>
        <div
          className="annotation-guide-progress"
          role="progressbar"
          aria-label="Lesson setup progress"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={completeCount}
        >
          <span style={{ width: `${steps.length ? (completeCount / steps.length) * 100 : 0}%` }} />
        </div>
      </header>
      {!collapsed && (
        <>
          <ol className={`annotation-guide-steps${showAll ? ' is-all' : ''}`}>
            {visible.map((step) => {
              const isDone = done(step);
              const expanded = !showAll || current === step.key;
              const stepIndex = steps.findIndex((item) => item.key === step.key) + 1;
              return (
                <li
                  key={step.key}
                  className={`${isDone ? 'is-done' : ''}${expanded ? ' is-current' : ''}`}
                >
                  <button
                    type="button"
                    className="annotation-guide-step-trigger"
                    aria-expanded={expanded}
                    onClick={() => setSelected(showAll && expanded ? '__none' : step.key)}
                  >
                    <span className="annotation-guide-step-number">
                      {isDone ? <Check size={13} /> : stepIndex}
                    </span>
                    <strong>
                      {step.title}
                      {step.optional && <small> · optional</small>}
                    </strong>
                    {showAll && <ChevronRight className="annotation-guide-chevron" size={14} />}
                  </button>
                  {expanded && (
                    <div className="annotation-guide-step-body">
                      <p>{step.how}</p>
                      <div className="annotation-guide-step-cta">
                        <button
                          type="button"
                          className="annotation-primary-button annotation-guide-showme"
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
                  onClick={() => {
                    setSelected(step.key);
                    setShowAll(false);
                  }}
                />
              ))}
            </div>
            <button
              type="button"
              className="annotation-guide-all"
              onClick={() => setShowAll((value) => !value)}
            >
              {showAll ? 'One step' : `All ${steps.length} steps`}
            </button>
          </footer>
          {!next && (
            <p className="annotation-guide-complete" role="status">
              Lesson ready. Press Play to preview it before you teach.
            </p>
          )}
        </>
      )}
    </section>
  );
}
