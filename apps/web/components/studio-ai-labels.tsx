'use client';

import { AiNote } from './ai-note';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import * as THREE from 'three';
import { Check, Loader2, Plus, RefreshCw, Shapes, Sparkles, Sprout, Workflow, X } from 'lucide-react';
import { ApiRequestError, apiFetch } from '../lib/api';
import { useNotify } from '../lib/browser-notify';
import { snapshotModel } from '../lib/model-snapshot';
import { GRADES } from '../lib/pioneers';
import { usePioneer } from '../lib/use-pioneer';
import { InlineProblem } from './ui/problem';

export type AiLabelHit = {
  position: THREE.Vector3;
  localPosition: THREE.Vector3;
  normal: THREE.Vector3;
  path: string[];
};
export type AiLabel = {
  label: string;
  title: string;
  body: string;
  ask: string | null;
  part: string | null;
};
export type PlacedAiLabel = AiLabel & { hit: AiLabelHit };

function meshPath(object: THREE.Object3D) {
  const path: string[] = [];
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.name) path.unshift(current.name);
    current = current.parent;
  }
  return path.slice(-100);
}

function visibleMeshes(scene: THREE.Object3D) {
  const meshes: THREE.Mesh[] = [];
  scene.traverseVisible((node) => {
    if ((node as THREE.Mesh).isMesh) meshes.push(node as THREE.Mesh);
  });
  return meshes;
}

/** The name a teacher would recognise: the mesh's own, or its parent node's when the mesh is unnamed. */
function partName(mesh: THREE.Object3D) {
  return mesh.name || mesh.parent?.name || '';
}

export function modelPartNames(scene: THREE.Object3D) {
  return [...new Set(visibleMeshes(scene).map(partName).filter(Boolean))].slice(0, 150);
}

function toHit(intersection: THREE.Intersection): AiLabelHit {
  const normal = intersection.face
    ? intersection.face.normal
        .clone()
        .applyMatrix3(new THREE.Matrix3().getNormalMatrix(intersection.object.matrixWorld))
        .normalize()
    : new THREE.Vector3(0, 1, 0);
  return {
    position: intersection.point.clone(),
    localPosition: intersection.object.worldToLocal(intersection.point.clone()),
    normal,
    path: meshPath(intersection.object),
  };
}

/**
 * Puts each label on the model's surface: on its named part when the AI matched one,
 * otherwise spread evenly over the outside of the model, away from pins already there.
 */
export function placeAiLabels(
  scene: THREE.Object3D,
  labels: AiLabel[],
  existing: THREE.Vector3[],
): PlacedAiLabel[] {
  scene.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(scene);
  if (box.isEmpty()) return [];
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1e-6);
  const raycaster = new THREE.Raycaster();
  const meshes = visibleMeshes(scene);
  const used = existing.map((point) => point.clone());
  const minGap = radius * 0.12;
  const farEnough = (point: THREE.Vector3) => used.every((other) => other.distanceTo(point) > minGap);

  const cast = (target: THREE.Vector3, direction: THREE.Vector3) => {
    raycaster.set(target.clone().addScaledVector(direction, radius * 3), direction.clone().negate());
    return raycaster.intersectObject(scene, true);
  };

  const onPart = (mesh: THREE.Mesh) => {
    const partCenter = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
    const outward = partCenter.clone().sub(center);
    const directions = [
      outward.lengthSq() > (radius * 0.05) ** 2 ? outward.normalize() : new THREE.Vector3(0, 0.4, 1).normalize(),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(0, -1, 0),
    ];
    let hidden: THREE.Intersection | null = null;
    for (const direction of directions) {
      const hits = cast(partCenter, direction);
      // Best: the part is the first thing seen from this side.
      if (hits[0]?.object === mesh && farEnough(hits[0].point)) return hits[0];
      hidden ??= hits.find((hit) => hit.object === mesh && farEnough(hit.point)) ?? null;
    }
    return hidden;
  };

  // Even directions over a sphere, for labels without a matching part.
  const spread: THREE.Intersection[] = [];
  const samples = 64;
  for (let index = 0; index < samples; index += 1) {
    // Sides and top only: a pin under the model is one nobody sees.
    const y = 0.95 - (index / (samples - 1)) * 1.3;
    const ring = Math.sqrt(1 - y * y);
    const angle = index * Math.PI * (3 - Math.sqrt(5));
    const direction = new THREE.Vector3(Math.cos(angle) * ring, y, Math.sin(angle) * ring);
    const hit = cast(center, direction)[0];
    if (hit) spread.push(hit);
  }
  const nextSpread = () => {
    let best: THREE.Intersection | null = null;
    let bestGap = -1;
    for (const hit of spread) {
      let gap = used.length ? Math.min(...used.map((point) => point.distanceTo(hit.point))) : radius;
      const normal = hit.face?.normal
        .clone()
        .applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld))
        .normalize();
      if (normal && normal.y < -0.5) gap *= 0.25; // faces pointing down are hard to see
      if (gap > bestGap) {
        best = hit;
        bestGap = gap;
      }
    }
    return best;
  };

  const placed: PlacedAiLabel[] = [];
  for (const label of labels) {
    const mesh = label.part ? meshes.find((item) => partName(item) === label.part) : undefined;
    const hit = (mesh && onPart(mesh)) || nextSpread();
    if (!hit) continue;
    used.push(hit.point.clone());
    placed.push({ ...label, part: mesh ? label.part : null, hit: toHit(hit) });
  }
  return placed;
}

const MOST_LABELS = 12;
type Focus = 'parts' | 'process' | 'real_life';
type Suggestion = {
  summary: string;
  ideas: { focus: Focus; topic: string; audiences: string[]; count: number }[];
};
const FOCUSES: Record<Focus, { label: string; icon: typeof Shapes }> = {
  parts: { label: 'Name the parts', icon: Shapes },
  process: { label: 'How it works', icon: Workflow },
  real_life: { label: 'In real life', icon: Sprout },
};
const LEVELS = [
  ...Array.from({ length: 7 }, (_, i) => `Class ${i + 6}`),
  'Diploma',
  'Undergraduate',
  'Postgraduate',
];
/** Where the example pins sit on the picture, as percentages. */
const PIN_SPOTS = [[50, 42], [33, 55], [66, 60], [40, 28], [63, 30], [50, 70], [27, 38], [75, 45], [36, 72], [64, 75], [50, 18], [22, 62]];

// Leo looks at each model once: opening the dialog again shows the same ideas and costs nothing.
const studied = new WeakMap<THREE.Object3D, Map<string, Promise<Suggestion>>>();
function study(scene: THREE.Object3D, body: Record<string, unknown>, again: boolean) {
  const answers = studied.get(scene) ?? new Map<string, Promise<Suggestion>>();
  studied.set(scene, answers);
  const key = `${body.title}|${body.language}`;
  const known = answers.get(key);
  if (known && !again) return known;
  const asked = apiFetch<Suggestion>('/learning/studio/labels/suggest', { method: 'POST', body });
  answers.set(key, asked);
  asked.catch(() => answers.get(key) === asked && answers.delete(key));
  return asked;
}
const listOf = (text: string) => text.split(',').map((item) => item.trim()).filter(Boolean);

type Props = {
  scene: THREE.Object3D;
  modelTitle: string;
  language: string;
  existing: { label: string; position: THREE.Vector3 }[];
  onApply: (labels: PlacedAiLabel[]) => void;
  onClose: () => void;
  /** Shown in the side panel next to the model instead of as a dialog. */
  inline?: boolean;
  /** Lesson context, so the teacher doesn't have to type it. */
  topic?: string;
  audience?: string;
  /** Write labels straight away, without the form. */
  autoStart?: boolean;
  onBusy?: (busy: boolean) => void;
};

export function StudioAiLabels({
  scene,
  modelTitle,
  language,
  existing,
  onApply,
  onClose,
  inline = false,
  topic: presetTopic = '',
  audience: presetAudience = '',
  autoStart = false,
  onBusy,
}: Props) {
  const parts = useMemo(() => modelPartNames(scene), [scene]);
  const [topic, setTopic] = useState(presetTopic);
  const [audiences, setAudiences] = useState(() => listOf(presetAudience));
  const [customLevel, setCustomLevel] = useState('');
  const [focus, setFocus] = useState<Focus | null>(null);
  const [picture, setPicture] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  // True from the first moment, so nothing can be sent before Leo's suggestions are in.
  const [studying, setStudying] = useState(!autoStart);
  const [studyError, setStudyError] = useState('');
  // Once the teacher types or picks something, Leo's ideas wait to be chosen instead of filling in.
  const touched = useRef(!!(presetTopic || presetAudience));
  const teaching = usePioneer();
  // Leo says how many labels suit the model; null until then, or until the teacher sets a number.
  const [count, setCount] = useState<number | null>(null);
  const countTouched = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [labels, setLabels] = useState<AiLabel[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());

  const started = useRef(false);
  useEffect(() => {
    onBusy?.(busy);
  }, [busy, onBusy]);
  useEffect(() => {
    if (!autoStart || started.current) return;
    started.current = true;
    void generate();
    // Runs once, when the panel opens.
  }, []);

  // Leo looks at the model as the dialog opens, once the teacher's own levels are known.
  const profileReady = !teaching.isPending;
  useEffect(() => {
    if (autoStart || !profileReady) return;
    let active = true;
    void lookAtModel(false, () => active);
    return () => {
      active = false;
    };
  }, [profileReady]);

  async function lookAtModel(again: boolean, wanted: () => boolean = () => true) {
    setStudying(true);
    setStudyError('');
    // Let the dialog appear before the picture is drawn.
    await new Promise((done) => setTimeout(done, 60));
    if (!wanted()) return;
    const image = picture ?? snapshotModel(scene);
    setPicture(image);
    try {
      const grades = teaching.data?.profile?.grades ?? [];
      const found = await study(
        scene,
        {
          title: modelTitle.trim().slice(0, 300) || '3D model',
          language,
          parts,
          most: MOST_LABELS,
          teaches: GRADES.filter((grade) => grades.includes(grade.value)).map((grade) => grade.label),
          ...(image ? { picture: image } : {}),
        },
        again,
      );
      if (!wanted()) return;
      setSuggestion(found);
      if (!touched.current && found.ideas[0]) choose(found.ideas[0]);
      else if (!countTouched.current && found.ideas[0]) setCount(found.ideas[0].count);
    } catch (cause) {
      if (wanted())
        setStudyError(cause instanceof ApiRequestError ? cause.message : 'Leo couldn’t look at the model just now.');
    } finally {
      if (wanted()) setStudying(false);
    }
  }

  function choose(idea: Suggestion['ideas'][number]) {
    setFocus(idea.focus);
    setTopic(idea.topic);
    setAudiences(idea.audiences);
    setCount(idea.count);
    countTouched.current = false;
  }
  const chosenIdea = suggestion?.ideas.find((idea) => idea.topic === topic && idea.focus === focus);
  const suggestedCount = (chosenIdea ?? suggestion?.ideas[0])?.count ?? null;
  function toggleLevel(level: string) {
    touched.current = true;
    setAudiences((now) => (now.includes(level) ? now.filter((item) => item !== level) : [...now, level]));
  }
  function addLevel() {
    const added = listOf(customLevel);
    if (!added.length) return;
    touched.current = true;
    setAudiences((now) => [...new Set([...now, ...added])]);
    setCustomLevel('');
  }
  /** Leo's levels and the teacher's own first, then the usual ones. */
  const levels = [
    ...new Set([...(suggestion?.ideas.flatMap((idea) => idea.audiences) ?? []), ...listOf(presetAudience), ...audiences, ...LEVELS]),
  ].sort((a, b) => levelRank(a) - levelRank(b));

  const notifyHere = useNotify();
  async function generate() {
    setBusy(true);
    setError('');
    try {
      const result = await apiFetch<{ labels: AiLabel[] }>('/learning/studio/labels', {
        method: 'POST',
        body: {
          title: modelTitle.trim().slice(0, 300) || '3D model',
          ...(topic.trim() ? { topic: topic.trim() } : {}),
          ...(audiences.length ? { audience: audiences.join(', ').slice(0, 200) } : {}),
          ...(focus ? { focus } : {}),
          language,
          // Without a number, Leo decides while writing.
          ...(count ? { count } : {}),
          parts,
          existing: existing.map((item) => item.label).slice(0, 100),
        },
      });
      setLabels(result.labels);
      setPicked(new Set(result.labels.map((_, index) => index)));
      if (!result.labels.length) setError('The AI found nothing new to label. Try a topic.');
      else notifyHere('Your labels are ready to check', modelTitle.trim().slice(0, 120));
    } catch (cause) {
      setError(
        cause instanceof ApiRequestError ? cause.message : 'The labels could not be written. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  function apply() {
    if (!labels) return;
    const chosen = labels.filter((_, index) => picked.has(index));
    const placed = placeAiLabels(
      scene,
      chosen,
      existing.map((item) => item.position),
    );
    if (!placed.length) {
      setError('These labels could not be placed on the model.');
      return;
    }
    onApply(placed);
  }

  const toggle = (index: number) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const Wrapper = inline ? InlineShell : DialogShell;
  return (
    <Wrapper busy={busy} onClose={onClose}>
        <header>
          <span>
            <Sparkles size={14} /> {inline ? 'Markers from Leo' : 'Generate labels with AI'}
          </span>
          <button type="button" aria-label="Close" onClick={onClose} disabled={busy}>
            <X size={14} />
          </button>
        </header>

        {!labels && inline && busy ? (
          <div className="studio-ai-thinking" role="status">
            <span className="studio-ai-orbit" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <strong>Leo is studying {modelTitle || 'the model'}…</strong>
            <span>Finding the parts worth pointing out{presetAudience ? ` to ${presetAudience}` : ''}, then writing a note and a question for each.</span>
          </div>
        ) : !labels ? (
          <div className="studio-ai-form">
            <div className="studio-ai-look" data-studying={studying || undefined}>
              <div className="studio-ai-picture" aria-hidden>
                {picture && <img src={picture} alt="" />}
                {studying && <i className="studio-ai-scan" />}
                {!studying &&
                  PIN_SPOTS.slice(0, count ?? 0).map(([left, top], index) => (
                    <b key={index} style={{ left: `${left}%`, top: `${top}%`, '--n': index } as CSSProperties}>
                      {index + 1}
                    </b>
                  ))}
              </div>
              <div role="status">
                <small>{studying ? 'Leo is looking at' : suggestion ? 'Leo sees' : 'Your model'}</small>
                <strong>{suggestion && !studying ? suggestion.summary : modelTitle || 'this model'}</strong>
                {studying ? (
                  <span>Working out what it can teach, and to whom…</span>
                ) : studyError ? (
                  <span>{studyError} You can fill this in yourself.</span>
                ) : null}
                {!studying && (suggestion || studyError) && (
                  <button type="button" onClick={() => void lookAtModel(true)} disabled={busy}>
                    <RefreshCw size={12} /> {suggestion ? 'New ideas' : 'Try again'}
                  </button>
                )}
              </div>
            </div>

            {(studying || suggestion) && (
              <div className="studio-ai-ideas" role="group" aria-label="Ideas from Leo">
                {studying
                  ? Object.values(FOCUSES).map((item) => (
                      <div key={item.label} className="studio-ai-idea" data-waiting aria-hidden>
                        <small>
                          <item.icon size={13} /> {item.label}
                        </small>
                        <i />
                        <i />
                      </div>
                    ))
                  : suggestion!.ideas.map((idea, index) => {
                      const { label, icon: IdeaIcon } = FOCUSES[idea.focus];
                      const chosen = topic === idea.topic && focus === idea.focus;
                      return (
                        <button
                          key={index}
                          type="button"
                          className="studio-ai-idea"
                          aria-pressed={chosen}
                          disabled={busy}
                          onClick={() => {
                            touched.current = true;
                            choose(idea);
                          }}
                        >
                          <small>
                            <IdeaIcon size={13} /> {label}
                          </small>
                          <strong>{idea.topic}</strong>
                          <span>
                            {[...idea.audiences, `${idea.count} labels`].join(' · ')}
                          </span>
                        </button>
                      );
                    })}
              </div>
            )}

            <label>
              Lesson topic
              <input
                value={topic}
                maxLength={500}
                placeholder={studying ? 'Leo is thinking of one…' : 'e.g. How a microscope magnifies'}
                onChange={(event) => {
                  touched.current = true;
                  setTopic(event.target.value);
                }}
              />
            </label>
            <fieldset className="studio-ai-levels">
              <legend>
                Class or audience <small>choose any that apply</small>
              </legend>
              {levels.map((level) => (
                <button key={level} type="button" aria-pressed={audiences.includes(level)} onClick={() => toggleLevel(level)}>
                  {audiences.includes(level) && <Check size={12} />}
                  {level}
                </button>
              ))}
              <span>
                <input
                  value={customLevel}
                  maxLength={60}
                  placeholder="Add another"
                  aria-label="Add another class or audience"
                  onChange={(event) => setCustomLevel(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    addLevel();
                  }}
                  onBlur={addLevel}
                />
                <Plus size={13} aria-hidden />
              </span>
            </fieldset>
            <div className="studio-ai-amount">
              <span>
                <label htmlFor="studio-ai-amount">How many labels</label>
                <small role="status">
                  {studying && !countTouched.current
                    ? 'Leo is counting what’s worth pointing out…'
                    : suggestedCount === null
                      ? count === null && 'Leo decides, unless you set a number'
                      : count === suggestedCount
                        ? `Leo suggests ${suggestedCount} for this model`
                        : null}
                </small>
                {!studying && suggestedCount !== null && count !== suggestedCount && (
                  <button
                    type="button"
                    onClick={() => {
                      countTouched.current = false;
                      setCount(suggestedCount);
                    }}
                  >
                    Use Leo’s {suggestedCount}
                  </button>
                )}
              </span>
              <div className="studio-ai-count" data-auto={count === null || undefined}>
                <input
                  id="studio-ai-amount"
                  type="range"
                  className="studio-range"
                  min={1}
                  max={MOST_LABELS}
                  value={count ?? 1}
                  aria-valuetext={count === null ? 'Leo decides' : undefined}
                  onChange={(event) => {
                    countTouched.current = true;
                    setCount(Number(event.target.value));
                  }}
                />
                <b>{count ?? '–'}</b>
              </div>
            </div>
          </div>
        ) : (
          <ol className="studio-ai-results">
            {labels.map((item, index) => (
              <li key={`${item.label}-${index}`} className={picked.has(index) ? 'is-picked' : ''}>
                <button type="button" onClick={() => toggle(index)} aria-pressed={picked.has(index)}>
                  <span className="studio-ai-tick">{picked.has(index) && <Check size={11} />}</span>
                  <span>
                    <strong>{item.label}</strong>
                    <em>{item.title}</em>
                    <span>{item.body}</span>
                    {item.ask && <span className="studio-ai-ask">Ask the class: {item.ask}</span>}
                    <small>{item.part ? `On part “${item.part}”` : 'Placed where it fits best'}</small>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}

        {error && <InlineProblem>{error}</InlineProblem>}

        <AiNote>Leo writes these with AI and can make mistakes. Check each note and where its pin lands.</AiNote>

        <footer>
          {!labels ? (
            <button type="button" className="studio-btn-primary studio-btn-block" onClick={generate} disabled={busy || studying}>
              {busy ? (
                <>
                  <Loader2 size={14} className="studio-ai-spin" /> Writing labels…
                </>
              ) : studying ? (
                <>
                  <Loader2 size={14} className="studio-ai-spin" /> Leo is getting ready…
                </>
              ) : (
                <>
                  <Sparkles size={14} /> {count === null ? 'Write labels' : `Write ${count} ${count === 1 ? 'label' : 'labels'}`}
                </>
              )}
            </button>
          ) : (
            <>
              <button type="button" className="studio-btn-secondary" onClick={generate} disabled={busy}>
                {busy ? <Loader2 size={13} className="studio-ai-spin" /> : <RefreshCw size={13} />} Try again
              </button>
              <button
                type="button"
                className="studio-btn-primary"
                onClick={apply}
                disabled={busy || !picked.size}
              >
                Add {picked.size} {picked.size === 1 ? 'label' : 'labels'}
              </button>
            </>
          )}
        </footer>
    </Wrapper>
  );
}

/** School classes in order, then college and university. */
function levelRank(level: string) {
  const grade = /^(?:class|grade)\s*(\d+)/i.exec(level);
  if (grade) return Number(grade[1]);
  if (/diploma/i.test(level)) return 20;
  if (/post|master|m\.?sc|ph\.?d/i.test(level)) return 40;
  return 30;
}

function DialogShell({ busy, onClose, children }: { busy: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <div className="studio-ai-backdrop" role="presentation" onClick={busy ? undefined : onClose}>
      <div
        className="studio-ai-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Generate labels with AI"
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

function InlineShell({ children }: { busy: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <div className="studio-ai-dialog studio-ai-inline" role="region" aria-label="Markers from Leo">
      {children}
    </div>
  );
}
