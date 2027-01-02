'use client';
/** The teacher's side of a learning picture: draw or redraw it, and correct its words and points. */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { MAX_PICTURE_LABELS, showPicture, type LessonPlan } from '@lessoncloud/types';
import { Crosshair, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useNotify } from '../lib/browser-notify';
import { TASK_CREDITS } from '../lib/credit-rates';
import { action, control, primaryAction } from './learning-ui';
import { LessonPicture, type Picture } from './lesson-picture';
import { MyPicturePicker } from './my-picture-picker';
import st from './picture-editor.module.css';
import { InlineProblem } from './ui/problem';

type Section = LessonPlan['sections'][number];
type Job = { busy: boolean; error?: string };
const PictureWork = createContext<{
  jobs: Record<string, Job>;
  draw: (section: Section, request: string) => void;
} | null>(null);

/** Keeps a drawing going while the teacher works on another section. */
export function PictureWorkProvider({
  lesson,
  onChange,
  children,
}: {
  lesson: { id?: string; plan: LessonPlan | null };
  onChange: (update: (plan: LessonPlan) => LessonPlan) => void;
  children: ReactNode;
}) {
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const notifyHere = useNotify();
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  async function draw(section: Section, request: string) {
    const plan = lesson.plan;
    if (!plan || jobs[section.id]?.busy) return;
    setJobs((all) => ({ ...all, [section.id]: { busy: true } }));
    try {
      const { visual } = await apiFetch<{ visual: Picture }>('/learning/pictures', {
        method: 'POST',
        body: {
          topic: (plan.topic || plan.title).slice(0, 200),
          audience: plan.audience.slice(0, 200),
          language: plan.language,
          title: section.title,
          text: section.body.slice(0, 2000),
          request,
          ...(lesson.id ? { lessonPlanId: lesson.id } : {}),
        },
      });
      if (!open.current) return;
      latest.current((current) => ({
        ...current,
        sections: current.sections.map((s) => {
          if (s.id !== section.id) return s;
          const { annotationStudio: _studio, ...rest } = s;
          return { ...rest, visual, ...(s.slides ? { slides: { ...s.slides, slides: showPicture(s.slides.slides) } } : {}) };
        }),
      }));
      setJobs((all) => ({ ...all, [section.id]: { busy: false } }));
      notifyHere('Your picture is ready', `For “${section.title}”`);
    } catch (error) {
      if (!open.current) return;
      setJobs((all) => ({ ...all, [section.id]: { busy: false, error: (error as Error).message } }));
      notifyHere('Your picture wasn’t made', `For “${section.title}”. Open it to try again.`);
    }
  }
  return <PictureWork.Provider value={{ jobs, draw: (s, r) => void draw(s, r) }}>{children}</PictureWork.Provider>;
}

export function PictureEditor({ section, onVisual }: { section: Section; onVisual: (visual: Picture) => void }) {
  const work = useContext(PictureWork);
  const [request, setRequest] = useState('');
  const [placing, setPlacing] = useState<number | null>(null);
  const picture = section.visual?.kind === 'picture' ? section.visual : null;
  const job = work?.jobs[section.id];
  const labels = picture?.labels ?? [];
  const parts = !picture?.form || picture.form === 'parts';
  const setLabels = (next: NonNullable<Picture['labels']>) => picture && onVisual({ ...picture, labels: next });
  const setLabel = (i: number, change: Partial<NonNullable<Picture['labels']>[number]>) =>
    setLabels(labels.map((l, n) => (n === i ? { ...l, ...change } : l)));
  return (
    <div className={st.editor}>
      {work && (
        <form
          className={st.draw}
          onSubmit={(e) => {
            e.preventDefault();
            work.draw(section, request.trim());
          }}
        >
          <label>
            {picture ? 'Draw another learning picture' : 'Draw a learning picture'}
            <textarea
              className={control}
              rows={2}
              maxLength={500}
              value={request}
              onChange={(e) => setRequest(e.target.value)}
              placeholder="Leave empty to let Leo decide, or say what it should show"
            />
          </label>
          <div>
            <button className={primaryAction} disabled={job?.busy}>
              <ImagePlus size={16} aria-hidden /> {job?.busy ? 'Drawing and checking…' : picture ? 'Redraw' : 'Draw picture'}
            </button>
            <small>
              {job?.busy
                ? 'About a minute. You can keep working on other sections.'
                : `About ${TASK_CREDITS.image_generate} credits. The drawing is only charged if it comes out right.`}
            </small>
          </div>
          {job?.error && <InlineProblem>{job.error} Your lesson hasn’t changed.</InlineProblem>}
        </form>
      )}
      <MyPicturePicker current={picture?.sourceId} onPick={onVisual} />
      {picture && (
        <div className={st.words}>
          {placing !== null && (
            <>
              <p role="status">
                Click where “{labels[placing]?.name || `label ${placing + 1}`}” is.{' '}
                <button type="button" className="underline" onClick={() => setPlacing(null)}>Cancel</button>
              </p>
              <LessonPicture
                picture={picture}
                onPoint={(x, y) => {
                  setLabel(placing, { x, y });
                  setPlacing(null);
                }}
              />
            </>
          )}
          {labels.map((label, i) => (
            <fieldset key={i}>
              <legend>{parts ? `Label ${i + 1}` : `Panel ${i + 1}`}</legend>
              <input
                className={control}
                aria-label={`Name ${i + 1}`}
                maxLength={60}
                value={label.name}
                onChange={(e) => setLabel(i, { name: e.target.value })}
              />
              <input
                className={control}
                aria-label={`Explanation ${i + 1}`}
                maxLength={200}
                value={label.note}
                placeholder="What it does"
                onChange={(e) => setLabel(i, { note: e.target.value })}
              />
              {parts && (
                <div>
                  <button type="button" className={action} onClick={() => setPlacing(i)}>
                    <Crosshair size={15} aria-hidden /> Move point
                  </button>
                  <button
                    type="button"
                    className={action}
                    aria-label={`Remove ${label.name || `label ${i + 1}`}`}
                    onClick={() => {
                      setPlacing(null);
                      setLabels(labels.filter((_, n) => n !== i));
                    }}
                  >
                    <Trash2 size={15} aria-hidden /> Remove
                  </button>
                </div>
              )}
            </fieldset>
          ))}
          {parts && labels.length < MAX_PICTURE_LABELS && (
            <button
              type="button"
              className={action}
              onClick={() => {
                setLabels([...labels, { name: 'New label', note: '', x: 0.5, y: 0.5 }]);
                setPlacing(labels.length);
              }}
            >
              <Plus size={15} aria-hidden /> Add a label
            </button>
          )}
          <label>
            The idea to take away
            <input
              className={control}
              maxLength={300}
              value={picture.caption ?? ''}
              onChange={(e) => onVisual({ ...picture, caption: e.target.value })}
            />
          </label>
        </div>
      )}
    </div>
  );
}
