'use client';
/** How the AI works, as a graph: real requests on it, or examples to play step by step. */
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AI_LOOP,
  BOOK_LOOP,
  HARNESS_EDGES,
  HARNESS_NODES,
  HARNESS_ROWS,
  HARNESS_STORIES,
  PROGRESS_NODES,
  type HarnessKind,
  type HarnessNode,
} from '../lib/harness-map';
import { AI_PROMPTS } from '@lessoncloud/db/ai-prompts';
import s from './harness-map.module.css';

/** The version in use for each prompt; null when it isn't known. */
export const PromptVersions = createContext<Record<string, string> | null>(null);

const COL = 148;
const ROW = 152;
const W = 126;
const H = 70;
const TOP = 52;
const LEFT = 12;
const WIDTH = LEFT * 2 + COL * 7 + W;
/** Free space right of the last box of the AI call row. */
const ROW_END = LEFT + COL * 5 + W + (COL - W) / 2;
const HEIGHT = ROW * HARNESS_ROWS.length;

const KIND_LABEL: Record<HarnessKind, string> = {
  teacher: 'Teacher',
  code: 'Code',
  ai: 'AI',
  store: 'Data',
};
const byId = new Map(HARNESS_NODES.map((n) => [n.id, n]));
const spot = (n: HarnessNode) => ({ x: LEFT + n.at[0] * COL, y: TOP + n.at[1] * ROW });

/** Straight runs joined by rounded corners. */
function routed(points: readonly (readonly [number, number])[]) {
  const toward = (p: readonly [number, number], q: readonly [number, number]) => {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const k = Math.min(8, d / 2) / d;
    return `${p[0] + (q[0] - p[0]) * k} ${p[1] + (q[1] - p[1]) * k}`;
  };
  return points
    .map((p, i) =>
      i === 0
        ? `M${p[0]} ${p[1]}`
        : i === points.length - 1
          ? `L${p[0]} ${p[1]}`
          : `L${toward(p, points[i - 1]!)} Q${p[0]} ${p[1]} ${toward(p, points[i + 1]!)}`,
    )
    .join(' ');
}

/** A line between two nodes: straight along a row, curved between rows, long ones through the gaps. */
function path(from: HarnessNode, to: HarnessNode) {
  const a = spot(from);
  const b = spot(to);
  const gap = (COL - W) / 2;
  const floor = ROW * 2;
  switch (`${from.id}-${to.id}`) {
    case 'books-library':
      return routed([[a.x + W / 2, a.y + H], [a.x + W / 2, a.y + H + 16], [b.x + W / 2, a.y + H + 16], [b.x + W / 2, b.y + H]]);
    // Beside the call row's boxes, never through them.
    case 'claim-web':
      return routed([[a.x + W / 2, a.y + H], [a.x + W / 2, ROW * 3 - 10], [ROW_END, ROW * 3 - 10], [ROW_END, ROW * 4 + 24], [b.x + W / 2, ROW * 4 + 24], [b.x + W / 2, b.y]]);
    case 'webpages-write':
      return routed([[a.x + W / 2 + 16, a.y], [a.x + W / 2 + 16, ROW * 3 - 22], [b.x + W / 2, ROW * 3 - 22], [b.x + W / 2, b.y + H]]);
    case 'approve-gate':
      return routed([[a.x + W / 2 - 16, a.y + H], [a.x + W / 2 - 16, floor - 19], [b.x + W / 2 + 10, floor - 19], [b.x + W / 2 + 10, b.y]]);
    case 'turn-gate':
      return routed([[a.x, a.y + H / 2], [a.x - gap, a.y + H / 2], [a.x - gap, floor - 8], [b.x + W / 2 - 10, floor - 8], [b.x + W / 2 - 10, b.y]]);
    case 'ready-turn':
      return routed([[a.x + W / 2 + 16, a.y], [a.x + W / 2 + 16, floor - 8], [a.x - gap, floor - 8], [a.x - gap, b.y + H / 2], [b.x + W, b.y + H / 2]]);
  }
  if (from.at[1] === to.at[1]) {
    const right = b.x > a.x;
    return `M${right ? a.x + W : a.x} ${a.y + H / 2} L${right ? b.x : b.x + W} ${b.y + H / 2}`;
  }
  const down = b.y > a.y;
  // Leave and arrive a little off centre, so the two directions of a pair don't overlap.
  const shift = down ? 16 : -16;
  const x1 = a.x + W / 2 + shift;
  const x2 = b.x + W / 2 + shift;
  const y1 = down ? a.y + H : a.y;
  const y2 = down ? b.y : b.y + H;
  const bend = Math.min(44, Math.abs(y2 - y1) / 2) * (down ? 1 : -1);
  return `M${x1} ${y1} C${x1} ${y1 + bend} ${x2} ${y2 - bend} ${x2} ${y2}`;
}

export type NodeState = 'done' | 'now' | 'failed';
export interface Light {
  nodes: Map<string, NodeState>;
  edges: Set<string>;
  /** The edge being travelled now. */
  flow: string;
  /** The state of each box of the AI call row, and what that row is doing. */
  loop: Map<string, NodeState>;
  loopNote: string;
  /** What the textbook row is doing. */
  bookNote: string;
  current: string;
}

/** The parts of a task the build row is lit from. */
export type TaskReport = {
  status: string;
  progress?: readonly { id: string; status: string }[];
};

const NO_LIGHT: Light = {
  nodes: new Map(), edges: new Set(), flow: '', loop: new Map(), loopNote: '', bookNote: '', current: '',
};

const RUNNING = ['queued', 'active'];

/** Lights the build row from what a real task reported. */
export function lightFromTask(task: TaskReport): Light {
  const nodes = new Map<string, NodeState>();
  let current = 'gate';
  nodes.set('gate', task.status === 'queued' ? 'now' : 'done');
  if (task.status !== 'queued') {
    nodes.set('claim', 'done');
    current = 'claim';
  }
  for (const step of task.progress ?? []) {
    const node = PROGRESS_NODES[step.id];
    if (!node) continue;
    // Pages are found by a search.
    if (node === 'webpages') nodes.set('web', 'done');
    nodes.set(node, step.status === 'working' ? 'now' : step.status === 'failed' ? 'failed' : 'done');
    current = node;
  }
  if (task.status === 'completed') {
    // Validation has no progress step of its own; a saved lesson has passed it.
    for (const id of ['validate', 'save', 'ready']) nodes.set(id, 'done');
    current = 'ready';
  } else if (!RUNNING.includes(task.status)) nodes.set(current, 'failed');
  const edges = new Set(
    HARNESS_EDGES.filter(([a, b]) => (byId.get(a)!.at[1] === 2 || a === 'web' || a === 'webpages') && nodes.has(a) && nodes.has(b)).map(
      ([a, b]) => `${a}-${b}`,
    ),
  );
  return { ...NO_LIGHT, nodes, edges, current };
}

/** The graph itself. It shrinks to fit its container, and scrolls sideways when that gets too small. */
export function HarnessBoard({
  light,
  picked,
  onPick,
}: {
  light: Light;
  picked: string | null;
  onPick: (id: string | null) => void;
}) {
  const board = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = board.current;
    if (!el) return;
    const fit = () => setScale(Math.max(0.78, Math.min(1.25, el.clientWidth / WIDTH)));
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // On a narrow screen the board scrolls sideways; keep the current node in view.
  useEffect(() => {
    const el = board.current;
    const node = byId.get(light.current);
    if (!el || !node || el.scrollWidth <= el.clientWidth + 1) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({
      left: (spot(node).x + W / 2) * scale - el.clientWidth / 2,
      behavior: calm ? 'auto' : 'smooth',
    });
  }, [light.current, scale]);

  return (
      <div className={s.scroll} ref={board}>
        <div style={{ width: WIDTH * scale, height: HEIGHT * scale }}>
        <div className={s.board} style={{ width: WIDTH, height: HEIGHT, transform: `scale(${scale})` }}>
          {HARNESS_ROWS.map((row, i) => (
            <div key={row.title} className={s.row} style={{ top: i * ROW, height: ROW }}>
              <strong>{row.title}</strong>
              <span>{(i === 3 && light.loopNote) || (i === 4 && light.bookNote) || row.note}</span>
            </div>
          ))}
          <svg width={WIDTH} height={HEIGHT} aria-hidden="true">
            <defs>
              {(['idle', 'used', 'flow'] as const).map((tone) => (
                <marker key={tone} id={`harness-${tone}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
                  <path d="M0 0 8 4 0 8Z" className={s[`tip-${tone}`]} />
                </marker>
              ))}
            </defs>
            {HARNESS_EDGES.map(([a, b]) => {
              const key = `${a}-${b}`;
              const looping = light.loop.get(a) === 'now' && light.loop.has(b) && light.loop.get(b) !== 'done';
              const tone = key === light.flow || looping ? 'flow' : light.edges.has(key) ? 'used' : 'idle';
              return (
                <path key={key} d={path(byId.get(a)!, byId.get(b)!)} className={s[tone]} markerEnd={`url(#harness-${tone})`} />
              );
            })}
          </svg>
          {HARNESS_NODES.map((node) => {
            const { x, y } = spot(node);
            const state = light.loop.get(node.id) ?? light.nodes.get(node.id);
            return (
              <button
                key={node.id}
                type="button"
                className={s.node}
                data-kind={node.kind}
                data-state={state}
                aria-pressed={picked === node.id}
                aria-current={light.current === node.id ? 'step' : undefined}
                style={{ left: x, top: y, width: W, height: H }}
                onClick={() => onPick(node.id === picked ? null : node.id)}
              >
                <strong>{node.label}</strong>
                <small>{node.hint}</small>
                <em>{KIND_LABEL[node.kind]}</em>
              </button>
            );
          })}
        </div>
        </div>
      </div>
  );
}

/** What one box does, and what happens when it fails. */
export function NodeDetail({ node }: { node: HarnessNode }) {
  const versions = useContext(PromptVersions);
  const prompts = AI_PROMPTS.filter((p) => p.nodes.includes(node.id));
  return (
    <section className={s.detail} aria-label="Details">
      <div>
        <h2>{node.label}</h2>
        <p>{node.what}</p>
        {node.file && <code>{node.file}</code>}
        {prompts.length > 0 && (
          <div className={s.prompts}>
            <h3>Prompts in use</h3>
            <ul>
              {prompts.map((p) => (
                <li key={p.key}>
                  {versions ? <Link href={`/prompts/${p.key}`} prefetch={false}>{p.name}</Link> : p.name}{' '}
                  <span>v{versions?.[p.key] ?? p.version}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <dl>
        <dt>Takes</dt>
        <dd>{node.takes}</dd>
        <dt>Gives</dt>
        <dd>{node.gives}</dd>
        <dt>If it fails</dt>
        <dd>{node.fails}</dd>
      </dl>
    </section>
  );
}

/** Written walk-throughs, played at a readable speed. */
export function HarnessExamples() {
  const [storyId, setStoryId] = useState(HARNESS_STORIES[0]!.id);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const story = HARNESS_STORIES.find((x) => x.id === storyId)!;
  const step = story.steps[at]!;
  const atEnd = at === story.steps.length - 1;

  useEffect(() => {
    if (!playing) return;
    if (atEnd) {
      setPlaying(false);
      return;
    }
    // AI steps stay a little longer, so the call loop below can be followed.
    const timer = setTimeout(() => setAt((i) => i + 1), step.ai ? 3600 : 2400);
    return () => clearTimeout(timer);
  }, [playing, atEnd, step]);

  const light = useMemo<Light>(() => {
    const nodes = new Map<string, NodeState>();
    const edges = new Set<string>();
    story.steps.slice(0, at + 1).forEach((x, i) => {
      nodes.set(x.node, i === at ? 'now' : 'done');
      if (i) edges.add(`${story.steps[i - 1]!.node}-${x.node}`);
    });
    return {
      nodes,
      edges,
      flow: at ? `${story.steps[at - 1]!.node}-${step.node}` : '',
      // An unanswered call gets as far as the jobs table and stops there.
      loop: new Map<string, NodeState>(
        step.ai === 'lost'
          ? [['call', 'now'], ['jobs', 'failed']]
          : step.ai
            ? [
                ...AI_LOOP.map((id) => [id, 'now'] as const),
                // Nothing found: the search ends at the library, and the model gets no passages.
                ...BOOK_LOOP.slice(0, step.books === 'found' ? 4 : step.books ? 3 : 0).map((id) => [id, 'now'] as const),
              ]
            : [],
      ),
      bookNote: step.books === 'found' ? 'Passages found and given to the model.' : step.books ? 'No passage fits, so the model gets none.' : '',
      loopNote: !step.ai
        ? ''
        : step.ai === 'lost'
          ? `${byId.get(step.node)!.label} asked, and no worker answered.`
          : `Working for: ${byId.get(step.node)!.label}`,
      current: step.node,
    };
  }, [story, at, step]);

  function choose(id: string) {
    setStoryId(id);
    setAt(0);
    setPicked(null);
    setPlaying(true);
  }
  function go(next: number) {
    setPlaying(false);
    setPicked(null);
    setAt(Math.max(0, Math.min(story.steps.length - 1, next)));
  }

  const shown = byId.get(picked ?? light.current);

  return (
    <>
      <div role="group" aria-label="Example" className={s.stories}>
        {HARNESS_STORIES.map((x) => (
          <button key={x.id} type="button" aria-pressed={x.id === storyId} onClick={() => choose(x.id)}>
            {x.name}
          </button>
        ))}
      </div>
      <section className={s.now} aria-label="Current step">
            <div className={s.controls}>
              <button type="button" aria-label="Previous step" disabled={!at} onClick={() => go(at - 1)}>
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                className={s.play}
                onClick={() => {
                  setPicked(null);
                  if (atEnd) setAt(0);
                  setPlaying(atEnd || !playing);
                }}
              >
                {playing ? <Pause size={16} /> : atEnd ? <RotateCcw size={16} /> : <Play size={16} />}
                {playing ? 'Pause' : atEnd ? 'Play again' : 'Play'}
              </button>
              <button type="button" aria-label="Next step" disabled={atEnd} onClick={() => go(at + 1)}>
                <ChevronRight size={18} />
              </button>
            </div>
            <div className={s.saying}>
              <p className={s.message}>“{story.message}”</p>
              <p className={s.says} aria-live="polite">
                <span>
                  {at + 1}/{story.steps.length}
                </span>
                {step.says}
              </p>
            </div>
      </section>

      <HarnessBoard
        light={light}
        picked={picked}
        onPick={(id) => {
          setPlaying(false);
          setPicked(id);
        }}
      />

      {shown && <NodeDetail node={shown} />}
      <p className={s.foot}>Examples are not live calls. They use no credits.</p>
    </>
  );
}
