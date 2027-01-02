import { ExternalLink } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import {
  frames,
  sessions,
  dayTwo,
  answerError,
  version,
  recallKey,
  type Answer,
  type Enrolment,
} from '@/lib/workshop';
import { LESSONCLOUD_ORIGIN } from '@/lib/catalog';
import { InlineProblem, Picture } from '../feedback';
import { Activity } from './activities';
const Model = dynamic(() => import('./model'), { ssr: false, loading: () => <p>Preparing 3D viewer…</p> });
const models: Record<number, string> = { 6: 'heart', 19: 'fuji', 21: 'fuji', 24: 'gears', 35: 'engine' };
const pictures: Record<number, string> = {
  1: 'home',
  2: 'lessons',
  20: 'model-lab',
  22: 'library',
  30: 'scene-builder',
  33: 'planner',
  36: 'lessons',
  42: 'discover',
};
const simulation = ['Open Build Simulation', '/workspace/scene-builder'] as const;
const tools: Record<number, readonly [string, string]> = {
  16: ['Open Experience Gallery', '/workspace/experience-gallery'],
  19: ['Open Experience Gallery', '/workspace/experience-gallery'],
  20: ['Open 3D Model Lab', '/workspace/model-lab'],
  22: ['Open my library', '/workspace/library'],
  24: simulation,
  25: simulation,
  26: simulation,
  30: simulation,
  31: ['Open lesson planner', '/workspace/lessons?create=1'],
  32: ['Open my sources', '/workspace/sources'],
  34: ['Open my lessons', '/workspace/lessons'],
  37: ['Open my lessons', '/workspace/lessons'],
};
function ToolButtons({ step }: { step: number }) {
  const current = tools[step] ?? frames[step - 1]?.link;
  const upcoming = tools[step + 1] ?? frames[step]?.link;
  const next = upcoming?.[1].startsWith('/workspace/') && upcoming[1] !== current?.[1] ? upcoming : null;
  if (!current && !next) return null;
  return (
    <aside className="lab">
      {([current, next] as const).map(
        (tool, i) =>
          tool && (
            <div className="buttons" key={tool[1]}>
              {i === 1 && <small className="font-bold">Next activity</small>}
              <a
                className={i === 0 ? 'action' : 'action secondary'}
                target="_blank"
                rel="noopener noreferrer"
                href={(tool[1].startsWith('/docs') ? '' : LESSONCLOUD_ORIGIN) + tool[1]}
              >
                {tool[0]} <ExternalLink size={16} />
              </a>
            </div>
          ),
      )}
      <small>Opens in a new tab. Return here to record your work.</small>
    </aside>
  );
}
function blank(index: number): Answer {
  const f = frames[index]!;
  return {
    text: Array(f.fields?.length ?? 0).fill(''),
    checked: Array(f.checks?.length ?? 0).fill(false),
    values:
      f.activity === 'plan'
        ? ['40', '5', '20', '10', '5']
        : f.activity === 'circuit'
          ? ['6', '10', 'closed']
          : Array(f.activity === 'sort' ? 4 : f.activity === 'recall' ? 5 : 0).fill(''),
  };
}
function score(a?: Answer) {
  return recallKey.filter((v, i) => v === a?.values[i]).length;
}
export function Player({
  course,
  leave,
  save,
  busy,
  problem,
}: {
  course?: Enrolment;
  leave: () => void;
  save: (index: number, a: Answer) => Promise<boolean>;
  busy: boolean;
  /** Why the last save didn’t work. */
  problem: string;
}) {
  const count = course?.records.length ?? 0;
  const [index, move] = useState(
      course?.certificate ? Math.max(0, count - 1) : Math.min(count, frames.length - 1),
    ),
    [drafts, update] = useState<Record<number, Answer>>({}),
    [error, warn] = useState('');
  const n = index + 1,
    f = frames[index]!,
    record = course?.records[index],
    a = record ?? drafts[index] ?? blank(index);
  const last = course?.certificate ? n === count : n === frames.length,
    locked = course?.day === 1 && n >= dayTwo;
  const session = [...sessions].reverse().find((s) => s[0] <= n)!;
  function go(i: number) {
    warn('');
    move(i);
    window.scrollTo(0, 0);
  }
  async function next() {
    if (course && !record) {
      const message = answerError(f, a);
      if (message) {
        warn(message);
        return;
      }
      if (!(await save(index, a))) return;
    }
    if (last) leave();
    else go(index + 1);
  }
  return (
    <div>
      <div className="buttons">
        <button disabled={busy} onClick={leave}>
          ← Workshops
        </button>
        <strong>
          {course?.name ?? 'Preview · progress is not saved'} · {version}
        </strong>
        <select
          aria-label="Workshop step"
          className="flex-1"
          value={index}
          disabled={busy}
          onChange={(e) => go(Number(e.target.value))}
        >
          {frames.map((x, i) => (
            <option key={i} value={i} disabled={!!course && (course.certificate ? i >= count : i > count)}>
              {i + 1}. {x.title}
            </option>
          ))}
        </select>
      </div>
      <progress value={course ? count : n} max={frames.length} />
      {locked ? (
        <section className="panel">
          <h2>Day 1 saved</h2>
          <p>Come back when your trainer opens Day 2. Refresh to check access.</p>
          <button className="action" onClick={() => location.reload()}>
            Refresh workshops
          </button>
        </section>
      ) : (
        <section className="panel" key={index}>
          <p className="eyebrow">
            Day {n < dayTwo ? 1 : 2} · {session[3]} · {session[1]} · {session[2]} min session
          </p>
          <div className="split">
            <div>
              <h1>{f.title}</h1>
              <p className="text-lg">{f.body}</p>
              <ToolButtons step={n} />
              {pictures[n] && (
                <Picture
                  width={880}
                  height={500}
                  src={'/docs/' + pictures[n] + '.png'}
                  alt={pictures[n] + ' in LessonCloud'}
                  className="rounded-xl border"
                />
              )}
              {n === 6 && (
                <Picture
                  width={680}
                  height={400}
                  src="/workshops/image6.png"
                  alt="Pulmonary and systemic circulation"
                />
              )}
              {n === 16 && (
                <div className="grid grid-cols-2 gap-2">
                  {['3D', 'AR', 'MR', 'VR'].map((x, i) => (
                    <figure key={x}>
                      <Picture src={'/workshops/image' + (20 + i) + '.png'} alt="" width={240} height={160} />
                      {x}
                    </figure>
                  ))}
                </div>
              )}
              {n === 39 && (
                <Picture
                  src="/workshops/pioneer-hero.webp"
                  alt="LessonCloud Pioneers"
                  width={600}
                  height={400}
                />
              )}
              {models[n] && <Model name={models[n]} />}
              {n === 28 && (
                <div className="lab">
                  <strong>Your Day 1 brief</strong>
                  {(course?.records[26] ?? drafts[26])?.text.map((x, i) => (
                    <p key={i}>{x}</p>
                  ))}
                </div>
              )}
              {n === frames.length && (
                <div className="lab">
                  Recall · Morning {score(course?.records[28] ?? drafts[28])}/5 · Closing{' '}
                  {score(course?.records[42] ?? drafts[42])}/5
                  <p>
                    Complete Day 2 to receive your Academy certificate immediately. Classroom follow-up is
                    optional.
                  </p>
                </div>
              )}
            </div>
            <fieldset disabled={!!record || busy}>
              <legend className="font-bold">
                {record
                  ? 'Saved in Academy'
                  : f.fields || f.checks || f.choices || f.activity
                    ? 'Your activity'
                    : 'Discuss with your group'}
              </legend>
              <Activity
                frame={f}
                a={a}
                set={(v) => {
                  warn('');
                  update({ ...drafts, [index]: v });
                }}
              />
              {!f.fields && !f.checks && !f.choices && !f.activity && (
                <label>
                  Optional notes
                  <textarea
                    rows={4}
                    maxLength={1200}
                    value={a.text[0] ?? ''}
                    onChange={(e) => update({ ...drafts, [index]: { ...a, text: [e.target.value] } })}
                  />
                </label>
              )}
              {(error || problem) && <InlineProblem>{error || problem}</InlineProblem>}
            </fieldset>
          </div>
          <div className="buttons border-t pt-5">
            <button className="action secondary" disabled={!index || busy} onClick={() => go(index - 1)}>
              Back
            </button>
            <span className="mr-auto">
              Step {n} of {frames.length}
            </span>
            <button className="action" disabled={busy} onClick={next}>
              {busy
                ? 'Saving…'
                : last
                  ? record
                    ? 'Done'
                    : course
                      ? 'Get certificate'
                      : 'Finish preview'
                  : record || !course
                    ? 'Next →'
                    : 'Save & continue →'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
