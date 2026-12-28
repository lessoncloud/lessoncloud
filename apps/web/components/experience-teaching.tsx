'use client';
import { useState } from 'react';
import type { AnimationClip } from 'three';
import type { Part, Project, Shot } from '../lib/experience-scene';
import { defaultMotion } from '../lib/experience-playback';
import css from './experience-studio.module.css';

export function MotionInspector({
  item,
  clips,
  shots,
  update,
}: {
  item: Part;
  clips: AnimationClip[];
  shots: Shot[];
  update: (patch: Partial<Part>) => void;
}) {
  const m = item.motion ?? defaultMotion;
  function change(patch: Partial<Part['motion']>) {
    update({ motion: { ...m, ...patch } });
  }
  if (!clips.length) return <p>This file has no embedded animations.</p>;
  return (
    <>
      <h3>Animation · {clips.length} clips</h3>
      <select
        aria-label="Animation clip"
        value={m.clip}
        onChange={(e) => change({ clip: +e.target.value })}
      >
        {clips.map((c, i) => (
          <option key={i} value={i}>
            {c.name || 'Clip ' + (i + 1)} · {c.duration.toFixed(1)}s
          </option>
        ))}
      </select>
      <label>
        Start
        <select
          aria-label="Animation trigger"
          value={m.trigger}
          onChange={(e) => change({ trigger: e.target.value })}
        >
          <option value="start">Every view</option>
          <option value="click">Student clicks model</option>
          {shots.map((s, i) => (
            <option key={s.id} value={s.id}>
              View {i + 1} · {s.title}
            </option>
          ))}
        </select>
      </label>
      <label>
        Delay (s)
        <input
          aria-label="Delay in seconds"
          type="number"
          min={0}
          max={120}
          step=".5"
          value={m.delay}
          onChange={(e) => change({ delay: Math.max(0, Math.min(120, +e.target.value)) })}
        />
      </label>
      <label>
        Speed
        <select value={m.speed} onChange={(e) => change({ speed: +e.target.value })}>
          {[0.25, 0.5, 1, 1.5, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      </label>
      <select
        aria-label="Repeat animation"
        value={m.loop}
        onChange={(e) => change({ loop: e.target.value as typeof m.loop })}
      >
        <option value="repeat">Loop</option>
        <option value="once">Play once</option>
        <option value="bounce">Ping-pong</option>
      </select>
      <label>
        Reverse
        <input
          type="checkbox"
          checked={m.reverse}
          onChange={(e) => change({ reverse: e.target.checked })}
        />
      </label>
      <p>Use Preview to run all models together. Each view starts its own clock.</p>
    </>
  );
}

const guide = [
  [
    'Set a goal',
    'Name the experience at the top. Under Learning goal, describe what students should be able to explain after exploring.',
  ],
  [
    'Build the simulation',
    'Use Add model for a GLB, Model library or Sketchfab. For a first lesson, try Earth and Moon on an empty canvas.',
  ],
  [
    'Direct attention',
    'Select a model. Use the arrows to move it, then type a short on-screen label. Lock finished objects to avoid moving them.',
  ],
  [
    'Plan movement',
    'For an animated model, choose a clip and its start trigger. Try a slower speed or delay the second model. For simulations without animation, skip this step.',
  ],
  [
    'Frame a view',
    'Drag to orbit, right-drag to pan and scroll to zoom. Capture view, then give it a title and a teaching note. Use Orthographic for size comparisons.',
  ],
  [
    'Check understanding',
    'Select a view. Add a question that students can answer from the simulation and an explanation they can reveal. Use the arrows to reorder views.',
  ],
  [
    'Rehearse as a student',
    'Open Preview. Follow the tour, test the labels and animation controls, and check that each question is visible. Exit preview to revise.',
  ],
  [
    'Use in a lesson',
    'Save draft keeps one editable simulation in this browser. Save to Library stores a student copy with visible objects, animations and the tour. Choose Use in lesson to start a lesson with that copy.',
  ],
];
export function TeacherGuide({
  doc,
  close,
  tryExample,
  preview,
}: {
  doc: Project;
  close: () => void;
  tryExample: () => void;
  preview: () => void;
}) {
  const [i, set] = useState(0);
  const [title, body] = guide[i]!;
  const ready = [
    !!doc.goal?.trim(),
    doc.parts.some((o) => o.visible),
    doc.parts.some((o) => o.label.trim()),
    doc.parts.some((o) => o.motion),
    doc.shots.some((s) => s.note.trim()),
    doc.shots.some((s) => s.question?.trim() && s.answer?.trim()),
  ];
  return (
    <div className={css.guide}>
      <div>
        <b>
          Teacher guide · {i + 1} / {guide.length}
        </b>
        <button aria-label="Close guide" onClick={close}>
          ×
        </button>
      </div>
      <progress max={guide.length} value={i + 1} />
      <h3>{title}</h3>
      <p>{body}</p>
      {ready[i] && <small>✓ Added to your simulation</small>}
      {i === 1 && !doc.parts.length && <button onClick={tryExample}>Load Earth and Moon</button>}
      {i === 6 && (
        <button disabled={!ready[1]} onClick={preview}>
          Preview as student
        </button>
      )}
      <div>
        <button disabled={!i} onClick={() => set(i - 1)}>
          Back
        </button>
        <button
          className={css.primary}
          onClick={() => (i === guide.length - 1 ? close() : set(i + 1))}
        >
          {i === guide.length - 1 ? 'Done' : 'Next tip'}
        </button>
      </div>
    </div>
  );
}

/** Bars show the first cycle relative to the beginning of each trigger. */
export function SceneTimeline({
  doc,
  models,
  select,
  selected,
}: {
  doc: Project;
  models: Record<string, { animations: AnimationClip[] }>;
  select: (id: string) => void;
  selected: string;
}) {
  const tracks = doc.parts.flatMap((o) => {
    const m = o.motion ?? defaultMotion;
    const clip = o.asset && models[o.asset]?.animations[m.clip];
    if (!o.visible || !clip) return [];
    const length = (clip.duration * (m.loop === 'bounce' ? 2 : 1)) / m.speed;
    const trigger =
      m.trigger === 'start'
        ? 'Every view'
        : m.trigger === 'click'
          ? 'On click'
          : 'View ' + (doc.shots.findIndex((s) => s.id === m.trigger) + 1);
    return [{ id: o.id, name: o.name, delay: m.delay, length, trigger }];
  });
  if (!tracks.length) return null;
  const end = Math.max(0.1, ...tracks.map((t) => t.delay + t.length));
  return (
    <details className={css.tracks}>
      <summary>
        Animation timeline · {tracks.length} {tracks.length === 1 ? 'model' : 'models'}
      </summary>
      <p>Select a track to edit its timing. Each bar shows one cycle after its trigger.</p>
      {tracks.map((t) => (
        <button key={t.id} data-active={t.id === selected} onClick={() => select(t.id)}>
          <span>
            {t.name}
            <small>{t.trigger}</small>
          </span>
          <span className={css.bar}>
            <i style={{ left: (100 * t.delay) / end + '%', width: (100 * t.length) / end + '%' }} />
          </span>
          <span>
            {+t.delay.toFixed(2)}–{+(t.delay + t.length).toFixed(2)}s
          </span>
        </button>
      ))}
    </details>
  );
}
