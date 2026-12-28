import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowRight,
  BookCopy,
  Box,
  ChevronLeft,
  ChevronRight,
  ClipboardPenLine,
  Lightbulb,
  LockKeyhole,
  Orbit,
  UsersRound,
} from 'lucide-react';
import { primaryAction, control } from '@/components/learning-ui';

const examples = [
  {
    title: 'Why does the Moon change shape?',
    topic: 'Earth science',
    steps: [
      'Sketch the Moon as it looked last night.',
      'Move the Moon around Earth in a 3D model. Track the sunlit side.',
      'Explain why we sometimes see only a crescent.',
    ],
  },
  {
    title: 'How does a gear train change speed?',
    topic: 'College · Mechanical engineering lab',
    steps: [
      'Predict the output speed when a 12-tooth gear drives a 36-tooth gear.',
      'Rotate the input three times and count the output rotations. Repeat with an idler gear.',
      'Explain which change affects direction and which changes the speed ratio.',
    ],
  },
  {
    title: 'What can a protein model tell us?',
    topic: 'University · Postgraduate biochemistry seminar',
    steps: [
      'Choose a published protein structure and identify a claim from the paper.',
      'Rotate the model, locate the region relevant to the claim and compare it with the paper’s figure.',
      'Separate direct observations from interpretations and identify one limitation of a static model.',
    ],
  },
  {
    title: 'How does blood travel through the heart?',
    topic: 'Biology',
    steps: [
      'Predict where blood goes after it leaves the lungs.',
      'Rotate a 3D heart and trace a path through the chambers.',
      'Draw the route back to the lungs and label each valve.',
    ],
  },
  {
    title: 'How many nets can make a cube?',
    topic: 'Geometry',
    steps: [
      'Draw six connected squares that might fold into a cube.',
      'Rotate a cube and identify the faces that should sit opposite each other.',
      'Fold the paper net and explain any overlap.',
    ],
  },
];
const labels = ['Opening question', '3D exploration', 'Check for understanding'];
const steps = [Lightbulb, Box, ClipboardPenLine];
const benefits = [
  [
    UsersRound,
    'Share the planning',
    'Invite a colleague to write the opening question while you plan the 3D demonstration.',
    'bg-indigo-100 text-indigo-700',
  ],
  [
    BookCopy,
    'Reuse a shared outline',
    'Keep teaching notes together. Open an outline in your own lesson builder and adapt it for another class.',
    'bg-teal-100 text-teal-800',
  ],
  [
    LockKeyhole,
    'Keep your lessons private',
    'Teammates see your name and shared drafts. Your personal lessons, files and token balance stay separate.',
    'bg-orange-100 text-orange-800',
  ],
] as const;

export function TeamWelcome({
  canHost,
  busy,
  onAction,
}: {
  canHost: boolean;
  busy: boolean;
  onAction?: (body: Record<string, string>) => void;
}) {
  const [index, setIndex] = useState(0);
  const example = examples[index]!;
  return (
    <>
      <section className="grid items-center gap-8 rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-indigo-50 to-violet-100 p-5 sm:p-8 lg:grid-cols-2 xl:p-12">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-indigo-700">
            <UsersRound size={17} /> Team planning
          </p>
          <h2 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-slate-900 xl:text-4xl">
            One outline, many classrooms.
          </h2>
          <p className="my-4 max-w-md text-sm leading-6 text-slate-600">
            Plan with colleagues, then tailor the lesson to your students. Anyone with an invite can join for
            free.
          </p>
          {onAction && (
            <>
              {canHost ? (
                <form
                  className="flex flex-wrap gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    onAction({ action: 'create', name: String(new FormData(e.currentTarget).get('name')) });
                  }}
                >
                  <input
                    className={control + ' min-w-0 flex-1 basis-40'}
                    name="name"
                    aria-label="Team name"
                    placeholder="Team name"
                    required
                    maxLength={100}
                  />
                  <button className={primaryAction} disabled={busy}>
                    Create team
                  </button>
                </form>
              ) : (
                <Link className={primaryAction} href="/pricing">
                  Host a team with Pro <ArrowRight size={16} />
                </Link>
              )}
              <form
                className="mt-6 border-t border-indigo-200 pt-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  onAction({ action: 'join', code: String(new FormData(e.currentTarget).get('code')) });
                }}
              >
                <label htmlFor="team-code" className="mb-2 block text-sm font-bold text-slate-900">
                  Have an invite code?
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    className={control + ' min-w-0 flex-1 basis-36 !bg-white'}
                    id="team-code"
                    name="code"
                    required
                    placeholder="Paste your one-time code"
                  />
                  <button
                    className={
                      control +
                      ' !border-indigo-200 !bg-white font-bold !text-indigo-700 hover:!bg-indigo-100'
                    }
                    disabled={busy}
                  >
                    Join team
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
        <article className="min-w-0 rounded-2xl border border-indigo-100 bg-white p-5 text-slate-900 shadow-xl shadow-indigo-900/10 sm:p-7">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-bold text-indigo-700">
              <Orbit size={18} /> Sample outline
            </span>
            <div className="flex items-center gap-1">
              <button
                className="rounded-lg p-2 hover:bg-indigo-50"
                aria-label="Previous example"
                onClick={() => setIndex((index + examples.length - 1) % examples.length)}
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-xs text-slate-600">
                {index + 1} / {examples.length}
              </span>
              <button
                className="rounded-lg p-2 hover:bg-indigo-50"
                aria-label="Next example"
                onClick={() => setIndex((index + 1) % examples.length)}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
          <div aria-live="polite">
            <p className="mt-4 text-xs font-semibold text-slate-500">{example.topic}</p>
            <h3 className="mt-1 text-xl font-bold tracking-tight">{example.title}</h3>
            <ol className="mt-5 space-y-4">
              {example.steps.map((text, i) => {
                const Icon = steps[i]!;
                return (
                  <li key={text} className="flex gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700">
                      <Icon size={18} />
                    </span>
                    <div>
                      <h4 className="text-sm font-bold">{labels[i]}</h4>
                      <p className="mt-1 text-sm leading-5 text-slate-600">{text}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
          <button
            className="mt-5 flex w-full items-center gap-2 border-t border-slate-100 pt-4 text-left text-sm font-bold text-indigo-700"
            onClick={() => {
              sessionStorage.setItem('void-start-prompt', [example.title, ...example.steps].join('\n'));
              location.assign('/workspace/lessons?create=1');
            }}
          >
            Use this outline in my lesson <ArrowRight size={15} />
          </button>
        </article>
      </section>
      <section aria-labelledby="benefits">
        <h2 id="benefits" className="mb-4 text-xl font-bold tracking-tight">
          Why teach as a team?
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {benefits.map(([Icon, title, body, color]) => (
            <article key={title} className="rounded-2xl border border-hairline bg-surface p-5">
              <span className={'mb-4 grid h-10 w-10 place-items-center rounded-xl ' + color}>
                <Icon size={21} />
              </span>
              <h3 className="font-bold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-ink-dim">{body}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="divide-y divide-hairline text-sm leading-6 text-ink-dim">
        {[
          [
            'Who needs Pro?',
            'Only the host needs Pro. A host can create one team and keep up to 100 shared outlines. Members use their own tokens when they generate lessons.',
          ],
          [
            'How do I invite a colleague?',
            'Create a team and select Generate invite code. Share it privately with one colleague. Each code works once and expires after 48 hours or when you generate another.',
          ],
          [
            'How do we edit together?',
            'Save an outline for the team. Colleagues can refresh drafts, open it and add their ideas. If someone saves first, copy your edits and reopen the latest draft.',
          ],
        ].map(([q, a]) => (
          <details className="py-4" key={q}>
            <summary className="cursor-pointer font-semibold text-ink">{q}</summary>
            <p className="mt-2 max-w-3xl">{a}</p>
          </details>
        ))}
      </section>
    </>
  );
}
