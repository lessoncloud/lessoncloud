'use client';
import { SceneLabel } from './scene-label';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, createPortal, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, OrthographicCamera } from '@react-three/drei';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as T from 'three';
import { clipTime, type Experience } from '../lib/experience-playback';
import { simLayer, type SimLayer as Sim } from '@lessoncloud/types/scene';
import { SimStore } from '../lib/sim/runtime';
import { SimLayer } from './sim/sim-layer';
import { SimPanel } from './sim/sim-panel';
import { ListenButton } from './listen-button';
import { useXRKit, XRExportRoot, XRStage, type XRPanelExtra } from './xr/xr-kit';
import { XRButtons, XROverlay } from './xr/xr-buttons';
import { useXRMode } from './xr/xr-context';
import { buildSimPanel } from './xr/sim-xr-panel';
import css from './experience-player.module.css';

type Clock = { time: number; playing: boolean; rate: number; clicks: Record<number, number> };

const LABEL_OFFSET = new T.Vector3(0, 1.28, 0);

function Playback({
  experience,
  index,
  clock,
  revision,
  reset,
  report,
  stop,
  playObject,
  labels,
  sim,
}: {
  sim?: { layer: Sim; store: SimStore };
  experience: Experience;
  index: number;
  clock: Clock;
  revision: number;
  reset: number;
  report: (time: number) => void;
  stop: (v: boolean) => void;
  playObject: (id: number) => void;
  labels: boolean;
}) {
  const { tour, animations } = experience;
  const view = tour.shots[index] ?? tour.view;
  const root = useMemo(() => clone(experience.root), [experience.root]);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [invalidate, revision]);
  const inXR = useXRMode().mode !== 'none';
  const mixer = useMemo(() => new T.AnimationMixer(root), [root]);
  const actions = useMemo(
    () => tour.objects.map((o) => (o.track ? mixer.clipAction(animations[o.track.index]!) : null)),
    [animations, mixer, tour],
  );
  useEffect(
    () => () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
    [mixer, root],
  );
  const last = useRef(0);
  useFrame((_, dt) => {
    if (clock.playing) {
      clock.time += Math.min(0.1, dt) * clock.rate;
      invalidate();
    }
    let pending = false;
    actions.forEach((action, i) => {
      const motion = tour.objects[i]?.track;
      if (!motion || !action) return;
      const start =
        motion.trigger === 'click'
          ? clock.clicks[i]
          : motion.trigger === 'start' || motion.trigger === tour.shots[index]?.id
            ? 0
            : undefined;
      if (start === undefined) {
        action.stop();
        return;
      }
      if (
        motion.loop !== 'once' ||
        clock.time - start < motion.delay + action.getClip().duration / motion.speed
      )
        pending = true;
      action.play();
      action.paused = true;
      action.time = clipTime(clock.time - start, action.getClip().duration, motion);
    });
    mixer.update(0);
    if (clock.playing && !pending) {
      clock.playing = false;
      stop(false);
      report(clock.time);
    }
    if (Math.abs(clock.time - last.current) > 0.06) {
      last.current = clock.time;
      report(clock.time);
    }
  });
  return (
    <>
      <ambientLight intensity={tour.ambient} />
      <directionalLight position={[5, 7, 4]} intensity={tour.light} />
      {tour.ground && !inXR && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.02, 0]} userData={{ xrIgnore: true }}>
          <planeGeometry args={[100, 100]} />
          <meshStandardMaterial color="#bac6da" />
        </mesh>
      )}
      <primitive
        object={root}
        onClick={(e: import('@react-three/fiber').ThreeEvent<MouseEvent>) => {
          if (e.delta > 4) return;
          let node = e.object;
          while (node.parent && node.parent !== root) node = node.parent;
          const i = root.children.indexOf(node);
          if (tour.objects[i]?.track?.trigger === 'click') {
            e.stopPropagation();
            playObject(i);
          }
        }}
      />
      {labels &&
        tour.objects.map(
          (o, i) =>
            o.label &&
            root.children[i] &&
            // Inside the object, so the label follows it when VR or AR moves the scene.
            <Fragment key={i}>
              {createPortal(
                <SceneLabel position={LABEL_OFFSET} xr={{ text: o.label }}>
                  <span className={css.tag}>{o.label}</span>
                </SceneLabel>,
                root.children[i]!,
              )}
            </Fragment>
        )}
      {view.ortho ? (
        <OrthographicCamera
          key={'ortho' + reset}
          makeDefault
          near={0.01}
          far={2000}
          position={view.position}
          zoom={view.zoom}
        />
      ) : (
        <PerspectiveCamera
          key={'perspective' + reset}
          makeDefault
          near={0.01}
          far={2000}
          position={view.position}
          fov={view.fov}
        />
      )}
      <OrbitControls key={'controls' + reset} makeDefault target={view.target} enabled={!inXR} />
      {sim && <SimLayer sim={sim.layer} store={sim.store} root={() => root} />}
    </>
  );
}

export function ExperiencePlayer({
  experience,
  onClose,
  handoffNote,
  handoffUrl,
}: {
  experience: Experience;
  handoffNote?: string;
  /** What the QR code opens, when it isn't this page (a public link, for example). */
  handoffUrl?: string;
  onClose?: () => void;
}) {
  const { tour, animations } = experience;
  const sim = useMemo(() => {
    const parsed = tour.sim ? simLayer.safeParse(tour.sim) : null;
    if (!parsed?.success) return undefined;
    const store = new SimStore();
    store.load(parsed.data);
    return { layer: parsed.data, store };
  }, [tour.sim]);
  const [index, setIndex] = useState(0),
    [reset, setReset] = useState(0),
    [labels, setLabels] = useState(true);
  const [answer, reveal] = useState(false),
    [time, report] = useState(0),
    [finished, finish] = useState(false);
  const step = tour.shots[index];
  const tracks = tour.objects.flatMap((o, i) =>
    o.track && ['start', 'click', step?.id].includes(o.track.trigger)
      ? [{ ...o.track, i, name: o.name }]
      : [],
  );
  const duration = Math.max(
    1,
    ...tracks.map(
      (t) => t.delay + (animations[t.index]!.duration * (t.loop === 'bounce' ? 2 : 1)) / t.speed,
    ),
  );
  const initial = () =>
    !!tracks.some((t) => t.trigger !== 'click') &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [playing, play] = useState(() => typeof window !== 'undefined' && initial()),
    [rate, speed] = useState(1);
  const clock = useRef<Clock>({ time: 0, rate: 1, playing, clicks: {} });
  const [seek, setSeek] = useState(0);
  const hasStarted = tracks.some(
    (t) => t.trigger !== 'click' || clock.current.clicks[t.i] !== undefined,
  );
  function update(patch: Partial<Clock>) {
    Object.assign(clock.current, patch);
    play(clock.current.playing);
    speed(clock.current.rate);
    report(clock.current.time);
    setSeek((n) => n + 1);
  }
  function visit(i: number) {
    const next = tour.shots[i];
    setIndex(i);
    reveal(false);
    finish(false);
    setReset((n) => n + 1);
    update({
      time: 0,
      clicks: {},
      playing:
        tour.objects.some(
          (o) => o.track && (o.track.trigger === 'start' || o.track.trigger === next?.id),
        ) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    });
  }
  function complete() {
    update({ playing: false });
    finish(true);
  }
  function playObject(i: number) {
    update({ playing: true, clicks: { ...clock.current.clicks, [i]: clock.current.time } });
  }
  const kit = useXRKit('scene');
  // The VR panel: the tour step with Previous / Next, then the simulation's controls.
  const xrPanel: XRPanelExtra = {
    version: [index, finished, answer],
    liveMs: sim ? 250 : undefined,
    build: (b) => {
      if (finished) {
        b.title('Tour complete');
        if (tour.goal) b.text(tour.goal);
        b.buttons([{ label: 'Explore again', act: () => visit(0), wide: true }]);
      } else if (step) {
        b.title(step.title);
        if (step.note) b.text(step.note, { lines: 7 });
        if (step.question) b.text(step.question, { bold: true, color: '#161b2e', lines: 3 });
        if (step.question && step.answer) {
          if (answer) b.text(step.answer, { lines: 6 });
          b.buttons([{ label: answer ? 'Hide explanation' : 'Check your thinking', act: () => reveal(!answer), wide: true }]);
        }
        if (tour.shots.length > 1 || step)
          b.buttons([
            { label: 'Previous', act: () => visit(index - 1), disabled: !index },
            { label: `${index + 1} / ${tour.shots.length}`, act: () => undefined, disabled: true },
            {
              label: index + 1 === tour.shots.length ? 'Finish' : 'Next',
              act: () => (index + 1 === tour.shots.length ? complete() : visit(index + 1)),
              active: true,
            },
          ]);
      } else if (tour.title) b.title(tour.title);
      if (sim) {
        if (step || finished) b.divider();
        buildSimPanel(b, sim.layer, sim.store);
      }
    },
  };
  return (
    <div className={css.player} style={{ background: tour.sky }}>
      <Canvas frameloop={kit.mode === 'none' ? 'demand' : 'always'}>
        <XRStage kit={kit} panel={xrPanel}>
          <XRExportRoot kit={kit}>
            <Playback
              experience={experience}
              index={index}
              clock={clock.current}
              report={report}
              stop={play}
              playObject={playObject}
              labels={labels}
              revision={seek}
              reset={reset}
              sim={sim}
            />
          </XRExportRoot>
        </XRStage>
      </Canvas>
      {sim && <SimPanel sim={sim.layer} store={sim.store} />}
      <XROverlay kit={kit}>{sim && <SimPanel sim={sim.layer} store={sim.store} />}</XROverlay>
      <div className={css.top}>
        <strong>{tour.title}</strong>
        <button onClick={() => setReset((n) => n + 1)}>Reset view</button>
        {tour.objects.some((o) => o.label) && (
          <button aria-pressed={labels} onClick={() => setLabels(!labels)}>
            {labels ? 'Hide' : 'Show'} labels
          </button>
        )}
        <XRButtons kit={kit} handoffNote={handoffNote} handoffUrl={handoffUrl} />
        {onClose && <button onClick={onClose}>Close</button>}
      </div>
      <div className={css.panel}>
        {tracks.length > 0 && !finished && (
          <div className={css.timeline}>
            {hasStarted && (
              <>
                <button onClick={() => update({ playing: !playing })}>
                  {playing ? 'Pause' : 'Play'}
                </button>
                <button
                  onClick={() =>
                    update({
                      time: 0,
                      playing: true,
                      clicks: Object.fromEntries(
                        Object.keys(clock.current.clicks).map((i) => [i, 0]),
                      ),
                    })
                  }
                >
                  Restart
                </button>
                <input
                  type="range"
                  aria-label="Animation time"
                  min={0}
                  max={Math.max(duration, time)}
                  step={0.01}
                  value={time}
                  onChange={(e) => update({ time: +e.target.value, playing: false })}
                />
                <output>{time.toFixed(1)}s</output>
                <select
                  aria-label="Playback speed"
                  value={rate}
                  onChange={(e) => update({ rate: +e.target.value })}
                >
                  {[0.25, 0.5, 1, 1.5, 2].map((v) => (
                    <option key={v} value={v}>
                      {v}×
                    </option>
                  ))}
                </select>
              </>
            )}
            {tracks
              .filter((t) => t.trigger === 'click')
              .map((t) => (
                <button key={t.i} onClick={() => playObject(t.i)}>
                  Play {t.name}
                </button>
              ))}
          </div>
        )}
        {finished ? (
          <>
            <strong>Tour complete</strong>
            <p>{tour.goal}</p>
            <button onClick={() => visit(0)}>Explore again</button>
          </>
        ) : (
          <>
            {index === 0 && tour.goal && (
              <p>
                <b>Goal</b> · {tour.goal}
              </p>
            )}
            {step && (
              <div key={index} aria-live="polite">
                <strong>{step.title}</strong>
                <p>{step.note}</p>
                <ListenButton text={`${step.title}. ${step.note ?? ''}`} />
                {step.question && (
                  <>
                    <b>{step.question}</b>{' '}
                    {step.answer && (
                      <button onClick={() => reveal(!answer)}>
                        {answer ? 'Hide explanation' : 'Check your thinking'}
                      </button>
                    )}
                    {answer && <p>{step.answer}</p>}
                  </>
                )}
                <nav>
                  <button disabled={!index} onClick={() => visit(index - 1)}>
                    Previous
                  </button>
                  {index + 1} / {tour.shots.length}
                  <button
                    onClick={() =>
                      index + 1 === tour.shots.length ? complete() : visit(index + 1)
                    }
                  >
                    {index + 1 === tour.shots.length ? 'Finish' : 'Next'}
                  </button>
                </nav>
              </div>
            )}
          </>
        )}
        {!step && !tour.goal && <p>Drag to orbit · Scroll or pinch to zoom</p>}
        {tour.objects.some((o) => o.credit) && (
          <details>
            <summary>Model credits</summary>
            {tour.objects.map(
              ({ credit: c }, i) =>
                c && (
                  <p key={i}>
                    <a href={c.sourceUrl} target="_blank" rel="noreferrer">
                      {c.modelName}
                    </a>{' '}
                    · {c.authorName} ·{' '}
                    {c.licenseUrl ? (
                      <a href={c.licenseUrl} target="_blank" rel="noreferrer">
                        {c.licenseLabel}
                      </a>
                    ) : (
                      c.licenseLabel
                    )}
                  </p>
                ),
            )}
          </details>
        )}
      </div>
    </div>
  );
}
