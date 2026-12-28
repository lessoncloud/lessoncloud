'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

const higherLevels = ['Diploma', 'College', 'University', 'Undergraduate', 'Postgraduate', 'Doctoral'];
const levels = [
  'Pre-primary',
  ...Array.from({ length: 12 }, (_, index) => String(index + 1)),
  ...higherLevels,
  'Other',
];
const subjects = [
  'Maths',
  'Science',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
  'English',
  'Hindi',
  'Social Science',
  'History',
  'Geography',
  'Art',
  'Engineering',
  'Medicine',
  'Nursing',
  'Architecture',
  'Business',
  'Economics',
  'Law',
  'Agriculture',
  'Other',
];

// Preserve the existing comma-separated profile format even when every chip is selected.
function profileText(name: string, selected: string[]) {
  const text = selected.join(', ');
  return text.length > (name === 'classes' ? 120 : 200) ? selected.join(',') : text;
}

const empty = { persona: '', classes: [] as string[], subjects: [] as string[], goal: '' };

export function WorkspaceQuestions({
  disabled,
  account,
  feedback,
  children,
}: {
  disabled: boolean;
  account?: ReactNode;
  feedback?: ReactNode;
  children: ReactNode;
}) {
  const [answers, setAnswers] = useState(empty);
  const [step, setStep] = useState(0);
  const direction = useRef(0);
  const panel = useRef<HTMLDivElement>(null);
  const teacher = answers.persona === 'teacher';
  const higher = answers.classes.some((level) => higherLevels.includes(level));
  const goals = teacher
    ? [
        higher ? 'Prepare a lecture' : 'Create a lesson',
        'Find 3D models for a lesson',
        'Share lessons with students',
        ...(higher ? ['Plan a lab or seminar'] : []),
      ]
    : [
        'Explore 3D models',
        'Study a topic',
        'Review lessons before an exam',
        ...(higher ? ['Prepare for a lab'] : []),
      ];
  const questions = [
    'How will you use LessonCloud?',
    teacher ? 'Which levels do you teach?' : 'What level are you studying at?',
    teacher ? 'Which subjects do you teach?' : 'Which subjects do you want to study?',
    'What would you like to do first?',
  ];
  if (account) questions.push('Your account details');
  const last = step === questions.length - 1;
  const educator = 'Teacher, lecturer or professor';
  const options = [[educator, 'Student'], levels, subjects, [...goals, 'Just exploring']][step];
  const multiple = step === 2 || (step === 1 && teacher);
  const chips = step === 1 || step === 2;
  const selected =
    [
      answers.persona ? [teacher ? educator : 'Student'] : [],
      answers.classes,
      answers.subjects,
      answers.goal ? [answers.goal] : [],
    ][step] ?? [];

  function choose(value: string) {
    if (step === 0) {
      const persona = value === educator ? 'teacher' : 'learner';
      if (persona !== answers.persona) setAnswers({ ...empty, persona });
    } else if (step === 3) {
      setAnswers({ ...answers, goal: value });
    } else {
      const values = !multiple
        ? [value]
        : selected.includes(value)
          ? selected.filter((item) => item !== value)
          : [...selected, value];
      setAnswers({ ...answers, [step === 1 ? 'classes' : 'subjects']: values, goal: '' });
    }
  }

  function move(delta: 1 | -1) {
    direction.current = delta;
    setStep(step + delta);
  }

  useEffect(() => {
    const node = panel.current;
    if (!node || !direction.current) return;
    node.querySelector('h2')?.focus();
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const animation = node.animate(
        [
          { opacity: 0, transform: `translateX(${direction.current * 20}px)` },
          { opacity: 1, transform: 'translateX(0)' },
        ],
        { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' },
      );
      return () => animation.cancel();
    }
  }, [step]);

  return (
    <div className="grid min-w-0 gap-5">
      {Object.entries(answers)
        .filter(([name]) => !(step === 3 && name === 'goal'))
        .map(([name, value]) => (
          <input
            key={name}
            type="hidden"
            name={name}
            value={Array.isArray(value) ? profileText(name, value) : value}
          />
        ))}
      <div className="flex items-center gap-3 text-xs font-medium text-ink-dim">
        <span aria-live="polite">
          Step {step + 1} of {questions.length}
        </span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hairline">
          <div
            className="h-full rounded-full bg-brand motion-safe:transition-all motion-safe:duration-300"
            style={{ width: `${(100 * (step + 1)) / questions.length}%` }}
          />
        </div>
      </div>
      <div ref={panel} className="min-h-56">
        <h2 tabIndex={-1} className="text-lg font-medium leading-snug outline-none">
          {questions[step]}
        </h2>
        {multiple && <p className="mt-1 text-sm text-ink-faint">Select all that apply.</p>}
        {options && (
          <fieldset
            key={step}
            disabled={disabled}
            aria-label={questions[step]}
            className={chips ? 'mt-4 flex min-w-0 flex-wrap gap-2' : 'mt-4 grid gap-2'}
          >
            {options.map((option) => {
              const active = selected.includes(option);
              return (
                <label
                  key={option}
                  className={`flex cursor-pointer items-center gap-3 border text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-brand focus-within:ring-offset-2 ${
                    chips
                      ? 'min-h-10 min-w-10 justify-center rounded-full px-3'
                      : 'min-h-12 rounded-control px-4 py-2'
                  } ${
                    active
                      ? 'border-brand bg-brand text-white'
                      : 'border-hairline bg-surface text-ink hover:border-brand'
                  }`}
                >
                  <input
                    type={multiple ? 'checkbox' : 'radio'}
                    name={multiple ? undefined : step === 3 ? 'goal' : 'choice'}
                    className={chips ? 'sr-only' : 'size-4 shrink-0 accent-brand'}
                    aria-label={/^\d+$/.test(option) ? `Class ${option}` : option}
                    required={step === 3}
                    value={option}
                    checked={active}
                    onChange={() => choose(option)}
                  />
                  {option}
                </label>
              );
            })}
          </fieldset>
        )}
        {account && (
          <fieldset hidden={!last} disabled={!last || disabled} className="mt-4 min-w-0">
            <div className="grid gap-4">{account}</div>
          </fieldset>
        )}
      </div>
      {last && feedback}
      <div className="flex items-center gap-3">
        {step > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => move(-1)}
            className="h-11 rounded-control border border-hairline px-4 text-sm hover:border-brand"
          >
            Back
          </button>
        )}
        {last ? (
          <fieldset
            disabled={disabled || (!account && !answers.goal)}
            className="grid min-w-0 flex-1 gap-3 disabled:opacity-60"
          >
            {children}
          </fieldset>
        ) : (
          <button
            key="next"
            type="button"
            disabled={disabled || !selected.length}
            className="h-11 flex-1 rounded-control bg-brand text-sm font-semibold text-white transition-colors hover:bg-brand-warm disabled:opacity-50"
            onClick={() => move(1)}
          >
            Continue
          </button>
        )}
      </div>
    </div>
  );
}
