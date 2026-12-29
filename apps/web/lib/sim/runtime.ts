import * as T from 'three';
import {
  asBool,
  asNumber,
  safeEvaluate,
  sceneScope,
  type Formula,
  type Scope,
  type SimLayer,
  type Value,
} from '@lessoncloud/types/scene';

/**
 * The live side of a simulation: the values the learner changes with the controls, the clock, and
 * which hotspot note is open. Shared by the 3D layer (reads it every frame) and the DOM panel
 * (re-renders when it changes).
 */
export class SimStore {
  state: Record<string, Value> = {};
  derived: Record<string, Formula> = {};
  time = 0;
  playing = true;
  openHotspot: string | null = null;
  version = 0;
  private cached: Scope | null = null;
  private listeners = new Set<() => void>();

  constructor() {
    this.playing =
      typeof window === 'undefined' || !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }
  /** Starts from the scene's own values (after it loads or the AI changes it). */
  load(sim: SimLayer | undefined) {
    this.state = { ...(sim?.state ?? {}) };
    this.derived = { ...(sim?.derived ?? {}) };
    this.time = 0;
    this.openHotspot = null;
    this.changed();
  }
  scope(): Scope {
    return (this.cached ??= sceneScope(this.state, this.derived, this.time));
  }
  value(f: Formula | undefined, fallback: Value = 0) {
    return safeEvaluate(f, this.scope(), fallback);
  }
  num(f: Formula | undefined, fallback = 0) {
    return asNumber(this.value(f, fallback));
  }
  bool(f: Formula | undefined, fallback = true) {
    return asBool(this.value(f, fallback));
  }
  /** Advances the clock; called once per frame by the 3D layer. */
  frame(dt: number) {
    if (this.playing) this.time += dt;
    this.cached = null;
  }
  set(key: string, value: Value) {
    this.state = { ...this.state, [key]: value };
    this.changed();
  }
  /** Applies `{ key: formula }` (a button or a click), each worked out before any is set. */
  apply(set: Record<string, Formula>) {
    const scope = this.scope();
    const next = { ...this.state };
    for (const [k, f] of Object.entries(set)) {
      const before = next[k];
      const v = safeEvaluate(f, scope, before ?? 0);
      next[k] = typeof before === 'boolean' ? asBool(v) : typeof before === 'number' ? asNumber(v) : v;
    }
    this.state = next;
    this.changed();
  }
  setPlaying(playing: boolean) {
    this.playing = playing;
    this.changed();
  }
  open(id: string | null) {
    this.openHotspot = id;
    this.changed();
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  snapshot = () => this.version;
  private changed() {
    this.cached = null;
    this.version++;
    this.listeners.forEach((fn) => fn());
  }
}

/* ------------------------------------------------------------------------------------------------
 * Finding what a behaviour or edit acts on.
 * --------------------------------------------------------------------------------------------- */

/** `part:<id>` or `part:<id>#<node>` inside `root`; entity ids come from `entities`. */
export function resolveTarget(
  ref: string,
  entities: Map<string, T.Object3D>,
  root: T.Object3D | null | undefined,
): T.Object3D | null {
  const m = /^part:([^#]+)(?:#(.+))?$/.exec(ref);
  if (!m) return entities.get(ref) ?? null;
  if (!root) return null;
  let part: T.Object3D | null = null;
  root.traverse((o) => {
    if (!part && o.userData.partId === m[1]) part = o;
  });
  if (!part || !m[2]) return part;
  let node: T.Object3D | null = null;
  (part as T.Object3D).traverse((o) => {
    if (!node && (o.userData.sourceName === m[2] || o.name === m[2])) node = o;
  });
  return node;
}

/* ------------------------------------------------------------------------------------------------
 * Per-frame effects. Behaviours and model edits never overwrite an object for good: each frame they
 * start from the object's own transform and colours ("base") and add their effect on top. When an
 * object is moved by something else (the editor's gizmo, a changed scene), the new values become
 * its base. When nothing acts on it any more, it goes back to its base.
 * --------------------------------------------------------------------------------------------- */

export type Effect = {
  offset: T.Vector3;
  rotate: T.Vector3; // radians, added
  scale: T.Vector3; // multiplied
  position?: T.Vector3; // replaces the base position (orbit, follow path)
  lookAt?: T.Vector3; // world point to face
  visible?: boolean;
  color?: T.Color;
  opacity?: number;
  emissive?: { color: T.Color; intensity: number };
};
export type Pose = { position: T.Vector3; quaternion: T.Quaternion; scale: T.Vector3 };
type Base = {
  position: T.Vector3;
  quaternion: T.Quaternion;
  scale: T.Vector3;
  visible: boolean;
  written?: { position: T.Vector3; quaternion: T.Quaternion; scale: T.Vector3; visible: boolean };
};
type MatBase = {
  color?: T.Color;
  emissive?: T.Color;
  emissiveIntensity?: number;
  opacity: number;
  transparent: boolean;
  written?: { color?: string; emissive?: string; emissiveIntensity?: number; opacity: number };
};
type ColorMat = T.Material & { color?: T.Color; emissive?: T.Color; emissiveIntensity?: number };

const poseOf = (o: Pose): Pose => ({ position: o.position.clone(), quaternion: o.quaternion.clone(), scale: o.scale.clone() });

export class Effects {
  private effects = new Map<T.Object3D, Effect>();
  private bases = new WeakMap<T.Object3D, Base>();
  private matBases = new WeakMap<T.Material, MatBase>();
  private touched = new Set<T.Object3D>();
  private tmp = new T.Quaternion();
  private euler = new T.Euler();
  /** The object the teacher is dragging: effects leave it alone until it is let go. */
  private held: { o: T.Object3D; start: Pose; base: Pose } | null = null;

  /** Starts a drag. The object stays where it is on screen, whatever its animation was doing. */
  grab(o: T.Object3D) {
    const b = this.bases.get(o);
    const start = poseOf(o);
    this.held = { o, start, base: b?.written ? poseOf(b) : start };
  }
  /**
   * Ends a drag and returns the object's own new pose: its old one plus what the drag changed, so
   * the part of the pose that came from an animation is never saved as the object's place.
   */
  release(): (Pose & { moved: T.Vector3 }) | null {
    if (!this.held) return null;
    const { o, start, base } = this.held;
    this.held = null;
    const moved = o.position.clone().sub(start.position);
    const grow = (now: number, was: number, own: number) => (Math.abs(was) < 1e-6 ? own : (own * now) / was);
    const pose: Pose = {
      position: base.position.clone().add(moved),
      quaternion: o.quaternion.clone().multiply(start.quaternion.clone().invert()).multiply(base.quaternion),
      scale: new T.Vector3(
        grow(o.scale.x, start.scale.x, base.scale.x),
        grow(o.scale.y, start.scale.y, base.scale.y),
        grow(o.scale.z, start.scale.z, base.scale.z),
      ),
    };
    this.place(o, pose);
    return { ...pose, moved };
  }
  /** Gives an object a new pose of its own; effects start from it in the next frame. */
  place(o: T.Object3D, pose: Pose) {
    o.position.copy(pose.position);
    o.quaternion.copy(pose.quaternion);
    o.scale.copy(pose.scale);
    const b = this.bases.get(o);
    if (!b) return;
    o.visible = b.visible;
    b.written = undefined;
  }

  /** The effect record for `o` this frame. */
  on(o: T.Object3D): Effect {
    let e = this.effects.get(o);
    if (!e) {
      e = { offset: new T.Vector3(), rotate: new T.Vector3(), scale: new T.Vector3(1, 1, 1) };
      this.effects.set(o, e);
    }
    return e;
  }
  private base(o: T.Object3D) {
    let b = this.bases.get(o);
    const w = b?.written;
    if (!b || !w) {
      b = { ...poseOf(o), visible: o.visible };
      this.bases.set(o, b);
      return b;
    }
    // Only what was changed from outside is new; the rest still holds this layer's own effects.
    if (!o.position.equals(w.position)) b.position.copy(o.position);
    if (!o.quaternion.equals(w.quaternion)) b.quaternion.copy(o.quaternion);
    if (!o.scale.equals(w.scale)) b.scale.copy(o.scale);
    if (o.visible !== w.visible) b.visible = o.visible;
    return b;
  }
  /** Writes this frame's effects and restores objects no longer affected. */
  commit() {
    const held = this.held?.o;
    for (const o of this.touched)
      if (!this.effects.has(o) && o !== held) {
        const b = this.bases.get(o);
        if (b) {
          o.position.copy(b.position);
          o.quaternion.copy(b.quaternion);
          o.scale.copy(b.scale);
          o.visible = b.visible;
          b.written = undefined;
        }
        this.restoreMaterials(o);
      }
    const heldBefore = held && this.touched.has(held);
    this.touched = new Set(this.effects.keys());
    if (heldBefore) this.touched.add(held);
    for (const [o, e] of this.effects) {
      if (o === held) continue;
      const b = this.base(o);
      o.position.copy(e.position ?? b.position).add(e.offset);
      o.quaternion.copy(b.quaternion);
      if (e.rotate.lengthSq()) o.quaternion.multiply(this.tmp.setFromEuler(this.euler.set(e.rotate.x, e.rotate.y, e.rotate.z)));
      if (e.lookAt) o.lookAt(e.lookAt);
      o.scale.copy(b.scale).multiply(e.scale);
      o.visible = e.visible ?? b.visible;
      b.written = { position: o.position.clone(), quaternion: o.quaternion.clone(), scale: o.scale.clone(), visible: o.visible };
      if (e.color || e.opacity !== undefined || e.emissive) this.paint(o, e);
      else this.restoreMaterials(o);
    }
    this.effects.clear();
  }
  private meshes(o: T.Object3D) {
    const out: T.Mesh[] = [];
    o.traverse((n) => {
      if ((n as T.Mesh).isMesh) out.push(n as T.Mesh);
    });
    return out;
  }
  /** A material of this mesh that is safe to change (model materials are shared, so copy once). */
  private own(mesh: T.Mesh): ColorMat[] {
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (!mesh.userData.simOwnMaterial && !mesh.userData.simEntity) {
      const copies = list.map((m) => m.clone());
      mesh.material = Array.isArray(mesh.material) ? copies : copies[0]!;
      mesh.userData.simOwnMaterial = true;
      return copies as ColorMat[];
    }
    return list as ColorMat[];
  }
  private matBase(m: ColorMat) {
    let b = this.matBases.get(m);
    const w = b?.written;
    const changed =
      !b ||
      !w ||
      (m.color && w.color !== m.color.getHexString()) ||
      (m.emissive && w.emissive !== m.emissive.getHexString()) ||
      w.opacity !== m.opacity;
    if (changed) {
      b = {
        color: m.color?.clone(),
        emissive: m.emissive?.clone(),
        emissiveIntensity: m.emissiveIntensity,
        opacity: m.opacity,
        transparent: m.transparent,
      };
      this.matBases.set(m, b);
    }
    return b!;
  }
  private paint(o: T.Object3D, e: Effect) {
    for (const mesh of this.meshes(o))
      for (const m of this.own(mesh)) {
        const b = this.matBase(m);
        if (m.color && b.color) m.color.copy(e.color ?? b.color);
        if (m.emissive && b.emissive) {
          if (e.emissive) {
            m.emissive.copy(e.emissive.color);
            m.emissiveIntensity = e.emissive.intensity;
          } else {
            m.emissive.copy(b.emissive);
            m.emissiveIntensity = b.emissiveIntensity ?? 1;
          }
        }
        const opacity = e.opacity !== undefined ? b.opacity * e.opacity : b.opacity;
        m.opacity = opacity;
        m.transparent = b.transparent || opacity < 1;
        b.written = {
          color: m.color?.getHexString(),
          emissive: m.emissive?.getHexString(),
          emissiveIntensity: m.emissiveIntensity,
          opacity: m.opacity,
        };
      }
  }
  private restoreMaterials(o: T.Object3D) {
    for (const mesh of this.meshes(o)) {
      if (!mesh.userData.simOwnMaterial && !mesh.userData.simEntity) continue;
      const list = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as ColorMat[];
      for (const m of list) {
        const b = this.matBases.get(m);
        if (!b?.written) continue;
        if (m.color && b.color) m.color.copy(b.color);
        if (m.emissive && b.emissive) m.emissive.copy(b.emissive);
        if (b.emissiveIntensity !== undefined) m.emissiveIntensity = b.emissiveIntensity;
        m.opacity = b.opacity;
        m.transparent = b.transparent;
        b.written = undefined;
      }
    }
  }
}

/* ------------------------------------------------------------------------------------------------
 * Paths.
 * --------------------------------------------------------------------------------------------- */

export function pathCurve(p: { points: [number, number, number][]; closed?: boolean; smooth?: boolean }) {
  const pts = p.points.map((v) => new T.Vector3(...v));
  if (p.smooth && pts.length > 2) return new T.CatmullRomCurve3(pts, !!p.closed, 'centripetal');
  const curve = new T.CurvePath<T.Vector3>();
  for (let i = 1; i < pts.length; i++) curve.add(new T.LineCurve3(pts[i - 1]!, pts[i]!));
  if (p.closed && pts.length > 2) curve.add(new T.LineCurve3(pts[pts.length - 1]!, pts[0]!));
  return curve;
}

export const DEG = Math.PI / 180;
export const axisIndex = { x: 0, y: 1, z: 2 } as const;
