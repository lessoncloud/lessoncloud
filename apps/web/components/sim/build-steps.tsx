'use client';
import { Check, Loader2 } from 'lucide-react';
import type { SceneBuildEvent, SceneProgress } from '@lessoncloud/types/scene';
import css from './scene-ai-bar.module.css';

/** Where a build is, put together from the events the server sends while Leo writes. */
export type BuildState = {
  at: 'understand' | 'logic' | 'models' | 'motion' | 'controls' | 'check' | 'open';
  progress?: SceneProgress;
  waiting?: boolean;
  problems?: number;
};
export const BUILD_START: BuildState = { at: 'understand' };

export function nextBuildState(state: BuildState, event: SceneBuildEvent): BuildState {
  if (event.step === 'waiting') return { ...state, waiting: true };
  if (event.step === 'writing') return { ...state, waiting: false };
  if (event.step === 'progress') return { at: event.progress.stage, progress: event.progress };
  return { ...state, at: 'check', waiting: false, problems: event.step === 'fixing' ? event.problems : undefined };
}

const count = (n: number, one: string, many = `${one}s`) => (n ? `${n} ${n === 1 ? one : many}` : '');
const listed = (parts: string[]) => parts.filter(Boolean).join(', ');

type Step = { id: BuildState['at']; label: string; detail: string; begun: boolean };

function stepsOf({ at, progress: p, waiting, problems }: BuildState): Step[] {
  const names = p?.objects ?? [];
  return [
    {
      id: 'understand', label: 'Understanding your request', begun: true,
      detail: waiting ? 'Leo is finishing another request first' : (p?.title ?? ''),
    },
    { id: 'logic', label: 'Working out the logic', detail: count(p?.values ?? 0, 'value or formula', 'values and formulas'), begun: !!p?.values },
    {
      id: 'models', label: 'Placing the objects', begun: !!names.length,
      // The newest ones: the list changes as Leo adds to it.
      detail: names.length > 3 ? `${names.slice(-3).join(', ')} and ${names.length - 3} more` : names.join(', '),
    },
    { id: 'motion', label: 'Making it move', detail: count(p?.motions ?? 0, 'movement'), begun: !!p?.motions },
    {
      id: 'controls', label: 'Adding controls and notes', begun: !!(p?.controls || p?.notes),
      detail: listed([count(p?.controls ?? 0, 'control'), count(p?.notes ?? 0, 'note')]),
    },
    {
      id: 'check', label: 'Checking that it works', begun: at === 'open',
      detail: problems ? `Leo is fixing ${count(problems, 'problem')}` : '',
    },
    { id: 'open', label: 'Opening your simulation', detail: '', begun: false },
  ];
}

/** Each step of a build, ticked off as it happens. `compact` shows only the current one. */
export function BuildSteps({ state, seconds, compact }: { state: BuildState; seconds: number; compact?: boolean }) {
  const steps = stepsOf(state);
  const current = steps.find((s) => s.id === state.at)!;
  const late = state.at === 'check' || state.at === 'open';
  return (
    <div className={css.status} data-steps={!compact || undefined}>
      {!compact && (
        <ol className={css.steps}>
          {steps.map((s) => {
            // Leo sometimes goes back to an earlier step, so only what has been written counts as done.
            const status = s.id === state.at ? 'now' : s.begun ? 'done' : late && s.id !== 'open' && s.id !== 'check' ? 'none' : 'next';
            return (
              <li key={s.id} data-status={status} aria-current={status === 'now' ? 'step' : undefined}>
                <span className={css.stepMark} aria-hidden>
                  {status === 'now' ? <Loader2 size={14} className={css.spin} /> : status === 'done' ? <Check size={13} strokeWidth={3} /> : null}
                </span>
                <b>{s.label}</b>
                {s.detail ? <span>{s.detail}</span> : status === 'none' ? <span>Not needed</span> : null}
              </li>
            );
          })}
        </ol>
      )}
      {compact && (
        <span aria-hidden>
          {current.label}
          {current.detail ? `: ${current.detail}` : ''} · {seconds}s
        </span>
      )}
      {!compact && <small className={css.clock}>{seconds}s so far</small>}
      <span className="sr-only" role="status">
        {current.label}
      </span>
      <i className={css.progress} aria-hidden />
    </div>
  );
}
