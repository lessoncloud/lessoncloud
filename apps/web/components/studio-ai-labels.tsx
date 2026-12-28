'use client';

import { AiNote } from './ai-note';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { Check, Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import { ApiRequestError, apiFetch } from '../lib/api';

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
  const [audience, setAudience] = useState(presetAudience);
  // A scan or a single-piece model has no parts to point at, so a few well-placed labels beat many
  // guessed ones. Models with named parts get one label per part, up to 6.
  const maxCount = parts.length >= 4 ? 12 : 5;
  const [count, setCount] = useState(() => (parts.length >= 4 ? Math.min(parts.length, 6) : 3));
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

  async function generate() {
    setBusy(true);
    setError('');
    try {
      const result = await apiFetch<{ labels: AiLabel[] }>('/learning/studio/labels', {
        method: 'POST',
        body: {
          title: modelTitle.trim().slice(0, 300) || '3D model',
          ...(topic.trim() ? { topic: topic.trim() } : {}),
          ...(audience.trim() ? { audience: audience.trim() } : {}),
          language,
          count,
          parts,
          existing: existing.map((item) => item.label).slice(0, 100),
        },
      });
      setLabels(result.labels);
      setPicked(new Set(result.labels.map((_, index) => index)));
      if (!result.labels.length) setError('The AI found nothing new to label. Try a topic.');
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
            <p>
              The AI writes labels for <strong>{modelTitle || 'this model'}</strong> and places each one on
              the part it describes. You can drag any pin afterwards.
            </p>
            <label>
              Lesson topic <small>optional</small>
              <input
                value={topic}
                maxLength={500}
                placeholder="e.g. How a microscope magnifies"
                onChange={(event) => setTopic(event.target.value)}
              />
            </label>
            <label>
              Class or audience <small>optional</small>
              <input
                value={audience}
                maxLength={200}
                placeholder="e.g. Class 8"
                onChange={(event) => setAudience(event.target.value)}
              />
            </label>
            <label>
              How many labels
              <div className="studio-ai-count">
                <input
                  type="range"
                  className="studio-range"
                  min={1}
                  max={maxCount}
                  value={count}
                  onChange={(event) => setCount(Number(event.target.value))}
                />
                <b>{count}</b>
              </div>
            </label>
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

        {error && <p className="studio-error-note">{error}</p>}

        <AiNote>Leo writes these with AI and can make mistakes. Check each note and where its pin lands.</AiNote>

        <footer>
          {!labels ? (
            <button type="button" className="studio-btn-primary studio-btn-block" onClick={generate} disabled={busy}>
              {busy ? (
                <>
                  <Loader2 size={14} className="studio-ai-spin" /> Writing labels…
                </>
              ) : (
                <>
                  <Sparkles size={14} /> Write {count} labels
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
