'use client';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import { TransformControls } from '@react-three/drei';
import * as T from 'three';
import { fillTemplate, type SceneOp, type SimBehaviour, type SimEntity, type SimLayer as Sim } from '@lessoncloud/types/scene';
import { axisIndex, DEG, Effects, pathCurve, resolveTarget, type SimStore } from '../../lib/sim/runtime';
import { SceneLabel, type SceneLabelXR } from '../scene-label';
import { EmitterParticles, FlowParticles } from './particles';
import { LiveText, Liquid, materialProps, Prefab } from './prefabs';
import css from './sim.module.css';

/**
 * Draws a scene's simulation layer inside a react-three-fiber Canvas and runs it: entities,
 * components, behaviours, model edits, hotspot pins and clicks. `root` is the object holding the
 * scene's own parts (models and shapes), so `part:<id>` and `part:<id>#<piece>` can be found.
 * `edit` is the Scene Builder's: objects can then be picked in the scene and moved, turned or resized.
 */
export function SimLayer({ sim, store, root, edit }: { sim: Sim; store: SimStore; root: () => T.Object3D | null; edit?: SimEdit }) {
  const entities = useRef(new Map<string, T.Object3D>());
  // Only the open note: lets VR/AR pins show which one is open without redrawing every frame.
  const openId = useSyncExternalStore(store.subscribe, () => store.openHotspot, () => null);
  const curves = useMemo(() => new Map(sim.paths.map((p) => [p.id, pathCurve(p)])), [sim.paths]);
  const ids = useMemo(() => new Set(sim.entities.map((e) => e.id)), [sim.entities]);
  const children = useMemo(() => {
    const map = new Map<string, SimEntity[]>();
    for (const e of sim.entities) {
      const key = e.parent && (ids.has(e.parent) || e.parent.startsWith('part:')) ? e.parent : '';
      map.set(key, [...(map.get(key) ?? []), e]);
    }
    return map;
  }, [sim.entities, ids]);
  const effects = useMemo(() => new Effects(), []);
  const select = useRef(edit?.select);
  select.current = edit?.select;
  const editable = !!edit;
  const ctx = useMemo<Ctx>(
    () => ({
      store,
      entities: entities.current,
      children,
      curves,
      root,
      effects,
      pick: editable ? (id) => select.current?.(id) : undefined,
    }),
    [store, children, curves, root, effects, editable],
  );
  const selected = edit && sim.entities.find((e) => e.id === edit.selected);
  const attached = [...children.keys()].filter((k) => k.startsWith('part:'));
  return (
    <group name="Simulation">
      <Clock store={store} />
      {(children.get('') ?? []).map((e) => (
        <EntityNode key={e.id} e={e} ctx={ctx} />
      ))}
      {attached.map((ref) => (
        <Attached key={ref} target={ref} ctx={ctx}>
          {(children.get(ref) ?? []).map((e) => (
            <EntityNode key={e.id} e={e} ctx={ctx} />
          ))}
        </Attached>
      ))}
      <Runner sim={sim} ctx={ctx} />
      {sim.behaviours.map((b) =>
        b.type === 'flow' && curves.get(b.path) ? (
          <FlowParticles key={b.id + JSON.stringify(b)} b={b} curve={curves.get(b.path)!} store={store} />
        ) : b.type === 'emitter' ? (
          <EmitterParticles key={b.id + JSON.stringify(b)} b={b} store={store} origin={originOf(b.at, ctx)} />
        ) : null,
      )}
      {sim.hotspots.map((h, i) => (
        <Pin
          key={h.id}
          target={h.target}
          offset={h.offset}
          ctx={ctx}
          xr={{ text: String(i + 1), active: openId === h.id, onSelect: () => store.open(store.openHotspot === h.id ? null : h.id) }}
        >
          <button
            type="button"
            className={css.pin}
            aria-label={`Note ${i + 1}: ${h.title}`}
            onClick={() => store.open(store.openHotspot === h.id ? null : h.id)}
          >
            {i + 1}
          </button>
        </Pin>
      ))}
      {sim.modelEdits
        .filter((m) => m.label)
        .map((m) => (
          <Pin key={m.id} target={m.target} offset={[0, 0.3, 0]} ctx={ctx} xr={{ text: m.label! }}>
            <span className={css.tag}>{m.label}</span>
          </Pin>
        ))}
      <Clicks sim={sim} ctx={ctx} />
      {edit && selected && <EntityGizmo key={selected.id} e={selected} sim={sim} ctx={ctx} edit={edit} />}
    </group>
  );
}

export type SimEdit = {
  selected: string;
  select: (id: string) => void;
  tool: 'translate' | 'rotate' | 'scale';
  snap: boolean;
  /** Saves the change as one undo step; false when the scene refused it. */
  apply: (ops: SceneOp[]) => boolean;
};

type Ctx = {
  store: SimStore;
  entities: Map<string, T.Object3D>;
  children: Map<string, SimEntity[]>;
  curves: Map<string, T.Curve<T.Vector3>>;
  root: () => T.Object3D | null;
  effects: Effects;
  pick?: (id: string) => void;
};

/** The behaviours that decide where an object is, so the editor can change the right thing. */
export function placedBy(sim: Sim, id: string) {
  const own = sim.behaviours.filter((b) => 'target' in b && b.target === id);
  return {
    orbit: own.find((b) => b.type === 'orbit'),
    path: own.find((b) => b.type === 'followPath'),
  };
}

const round = (n: number, places = 3) => Number(n.toFixed(places)) || 0;

/** The move, turn and resize handles on the selected object. */
function EntityGizmo({ e, sim, ctx, edit }: { e: SimEntity; sim: Sim; ctx: Ctx; edit: SimEdit }) {
  const [object, setObject] = useState<T.Object3D | null>(null);
  useFrame(() => {
    const o = ctx.entities.get(e.id) ?? null;
    if (o !== object) setObject(o);
  });
  const { effects } = ctx;
  useEffect(() => () => void effects.release(), [effects]);
  const { orbit, path } = placedBy(sim, e.id);
  // An object that follows a path goes where the path is, so there is nothing to drag.
  if (!object || (path && (edit.tool === 'translate' || (path.align && edit.tool === 'rotate')))) return null;
  const drop = () => {
    const before = { position: e.position ?? [0, 0, 0], rotation: e.rotation ?? [0, 0, 0] };
    const pose = effects.release();
    if (!pose) return;
    let op: SceneOp;
    if (edit.tool === 'translate') {
      const { x, y, z } = pose.moved;
      if (!x && !y && !z) return;
      op = orbit
        ? { op: 'update', kind: 'behaviour', id: orbit.id, set: { center: [round(orbit.center[0] + x), round(orbit.center[1] + y), round(orbit.center[2] + z)] } }
        : { op: 'update', kind: 'entity', id: e.id, set: { position: pose.position.toArray().map((n) => round(n)) } };
    } else if (edit.tool === 'rotate') {
      const r = new T.Euler().setFromQuaternion(pose.quaternion);
      op = { op: 'update', kind: 'entity', id: e.id, set: { rotation: [r.x, r.y, r.z].map((n) => round(n / DEG, 2)) } };
    } else op = { op: 'update', kind: 'entity', id: e.id, set: { scale: pose.scale.toArray().map((n) => Math.max(0.01, round(Math.abs(n)))) } };
    if (edit.apply([op])) return;
    // Refused (too far away, for example): back to where the scene has it.
    const scale = e.scale ?? 1;
    effects.place(object, {
      position: new T.Vector3(...before.position),
      quaternion: new T.Quaternion().setFromEuler(new T.Euler(...(before.rotation.map((d) => d * DEG) as [number, number, number]))),
      scale: typeof scale === 'number' ? new T.Vector3(scale, scale, scale) : new T.Vector3(...scale),
    });
  };
  return (
    <TransformControls
      object={object}
      mode={edit.tool}
      size={0.8}
      translationSnap={edit.snap ? 0.25 : null}
      rotationSnap={edit.snap ? Math.PI / 12 : null}
      scaleSnap={edit.snap ? 0.1 : null}
      onMouseDown={() => effects.grab(object)}
      onMouseUp={drop}
    />
  );
}

/** Hidden objects are still hit by three.js rays. */
function shown(o: T.Object3D | null) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

const find = (ref: string, ctx: Ctx) => resolveTarget(ref, ctx.entities, ctx.root());

function originOf(at: string | undefined, ctx: Ctx) {
  const out = new T.Vector3();
  return () => {
    if (!at) return null;
    const o = find(at, ctx);
    return o ? o.getWorldPosition(out) : null;
  };
}

/** Advances the simulation clock first each frame and keeps frames coming while it runs. */
function Clock({ store }: { store: SimStore }) {
  useFrame((state, dt) => {
    store.frame(Math.min(dt, 0.1));
    state.invalidate();
  });
  return null;
}

/** Renders children inside an object of the scene (a model or one of its pieces) once it exists. */
function Attached({ target, ctx, children }: { target: string; ctx: Ctx; children: ReactNode }) {
  const [object, setObject] = useState<T.Object3D | null>(null);
  useFrame(() => {
    const o = find(target, ctx);
    if (o !== object) setObject(o);
  });
  return object ? createPortal(children, object) : null;
}

/** A screen pin that follows a target. */
function Pin({
  target,
  offset,
  ctx,
  children,
  xr,
}: {
  target: string;
  offset?: [number, number, number];
  ctx: Ctx;
  children: ReactNode;
  xr?: SceneLabelXR;
}) {
  const group = useRef<T.Group>(null);
  const box = useMemo(() => new T.Box3(), []);
  const at = useMemo(() => new T.Vector3(), []);
  const zero = useMemo(() => new T.Vector3(), []);
  useFrame(() => {
    const o = find(target, ctx);
    if (!group.current) return;
    group.current.visible = !!o;
    if (!o) return;
    // A model piece has no useful origin: use the middle of its box.
    if (target.includes('#')) box.setFromObject(o).getCenter(at);
    else o.getWorldPosition(at);
    at.add(zero.set(...(offset ?? [0, 0.6, 0])));
    // The pin's parent may be moved or scaled (VR and AR placement): work in its own space.
    group.current.parent?.worldToLocal(at);
    group.current.position.copy(at);
    zero.set(0, 0, 0);
  });
  return (
    <group ref={group}>
      <SceneLabel position={zero} xr={xr}>
        {children}
      </SceneLabel>
    </group>
  );
}

/* ---------- entities ---------- */

function EntityNode({ e, ctx }: { e: SimEntity; ctx: Ctx }) {
  const scale = typeof e.scale === 'number' ? ([e.scale, e.scale, e.scale] as const) : (e.scale ?? [1, 1, 1]);
  const rotation = (e.rotation ?? [0, 0, 0]).map((d) => d * DEG) as [number, number, number];
  return (
    <group
      ref={(o) => {
        if (o) ctx.entities.set(e.id, o);
        else ctx.entities.delete(e.id);
      }}
      name={e.name ?? e.id}
      position={e.position ?? [0, 0, 0]}
      rotation={rotation}
      scale={scale as [number, number, number]}
      userData={{ simId: e.id }}
      onClick={
        ctx.pick
          ? (ev) => {
              if (ev.delta >= 4 || !shown(ev.object)) return;
              ev.stopPropagation();
              ctx.pick?.(e.id);
            }
          : undefined
      }
    >
      <EntityContent e={e} ctx={ctx} />
      {e.label && <LiveText position={[0, labelHeight(e), 0]} text={() => fillTemplate(e.label!, ctx.store.scope())} store={ctx.store} />}
      {(ctx.children.get(e.id) ?? []).map((c) => (
        <EntityNode key={c.id} e={c} ctx={ctx} />
      ))}
    </group>
  );
}

function labelHeight(e: SimEntity) {
  if (e.kind === 'prefab') return 1.6;
  if (e.size) return e.size[1] / 2 + 0.35;
  if (e.height) return e.height / 2 + 0.35;
  return (e.radius ?? 0.5) + 0.35;
}

function Material({ e }: { e: SimEntity }) {
  return <meshStandardMaterial {...materialProps(e.material)} side={e.kind === 'plane' || e.kind === 'lathe' ? T.DoubleSide : T.FrontSide} />;
}

function EntityContent({ e, ctx }: { e: SimEntity; ctx: Ctx }) {
  const mesh = (geometry: ReactNode) => (
    <mesh userData={{ simEntity: true }}>
      {geometry}
      <Material e={e} />
    </mesh>
  );
  const r = e.radius ?? 0.5;
  const h = e.height ?? 1;
  switch (e.kind) {
    case 'box':
      return mesh(<boxGeometry args={e.size ?? [1, 1, 1]} />);
    case 'sphere':
      return mesh(<sphereGeometry args={[r, 40, 28]} />);
    case 'cylinder':
      return mesh(<cylinderGeometry args={[e.radiusTop ?? r, r, h, 40]} />);
    case 'cone':
      return mesh(<coneGeometry args={[r, h, 40]} />);
    case 'torus':
      return mesh(<torusGeometry args={[r, e.thickness ?? 0.1, 16, 64]} />);
    case 'capsule':
      return mesh(<capsuleGeometry args={[e.radius ?? 0.25, h, 8, 20]} />);
    case 'plane':
      return mesh(<planeGeometry args={[e.size?.[0] ?? 1, e.size?.[1] ?? 1]} />);
    case 'tube':
      return <Tube e={e} curve={e.path ? ctx.curves.get(e.path) : undefined} />;
    case 'line':
      return <PathLine e={e} curve={e.path ? ctx.curves.get(e.path) : undefined} />;
    case 'lathe':
      return <Lathe e={e} />;
    case 'extrude':
      return <Extrude e={e} />;
    case 'arrow':
      return <Arrow e={e} store={ctx.store} />;
    case 'label':
      return <LiveText position={[0, 0, 0]} text={() => fillTemplate(e.text ?? '', ctx.store.scope())} store={ctx.store} tone="light" />;
    case 'liquid':
      return (
        <Liquid
          shape={e.shape ?? 'box'}
          size={e.shape === 'cylinder' ? [r * 2, h, r * 2] : (e.size ?? [1, h, 1])}
          level={() => ctx.store.num(e.level, 0.5)}
          color={e.material?.color ?? '#3ba7ff'}
          waves={e.waves}
          store={ctx.store}
        />
      );
    case 'prefab':
      return <Prefab name={e.prefab ?? ''} params={e.params} store={ctx.store} />;
    case 'group':
    default:
      return null;
  }
}

function Tube({ e, curve }: { e: SimEntity; curve?: T.Curve<T.Vector3> }) {
  const geometry = useMemo(() => {
    if (!curve) return null;
    const segments = Math.min(600, Math.max(24, Math.ceil(curve.getLength() * 16)));
    return new T.TubeGeometry(curve, segments, e.radius ?? 0.05, 10, false);
  }, [curve, e.radius]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} userData={{ simEntity: true }}>
      <Material e={e} />
    </mesh>
  );
}

function PathLine({ e, curve }: { e: SimEntity; curve?: T.Curve<T.Vector3> }) {
  const line = useMemo(() => {
    if (!curve) return null;
    const geometry = new T.BufferGeometry().setFromPoints(curve.getSpacedPoints(Math.max(8, Math.ceil(curve.getLength() * 10))));
    return new T.Line(geometry, new T.LineBasicMaterial({ color: e.material?.color ?? '#475569', transparent: true, opacity: e.material?.opacity ?? 1 }));
  }, [curve, e.material?.color, e.material?.opacity]);
  useEffect(() => () => line?.geometry.dispose(), [line]);
  return line ? <primitive object={line} /> : null;
}

function Lathe({ e }: { e: SimEntity }) {
  const geometry = useMemo(() => new T.LatheGeometry((e.points ?? [[0, 0], [0.5, 0], [0.5, 1]]).map(([x, y]) => new T.Vector2(Math.abs(x), y)), 48), [e.points]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} userData={{ simEntity: true }}>
      <Material e={e} />
    </mesh>
  );
}

function Extrude({ e }: { e: SimEntity }) {
  const geometry = useMemo(() => {
    const pts = e.points ?? [[0, 0], [1, 0], [0, 1]];
    const shape = new T.Shape(pts.map(([x, y]) => new T.Vector2(x, y)));
    const depth = e.depth ?? 0.2;
    const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    g.translate(0, 0, -depth / 2);
    return g;
  }, [e.points, e.depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} userData={{ simEntity: true }}>
      <Material e={e} />
    </mesh>
  );
}

function Arrow({ e, store }: { e: SimEntity; store: SimStore }) {
  const ref = useRef<T.Group>(null);
  const quaternion = useMemo(
    () => new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...(e.direction ?? [0, 1, 0])).normalize()),
    [e.direction],
  );
  const color = e.material?.color ?? '#ef4444';
  const shaft = useRef<T.Mesh>(null);
  const head = useRef<T.Mesh>(null);
  useFrame(() => {
    const L = Math.max(0, store.num(e.length, 1));
    if (!shaft.current || !head.current || !ref.current) return;
    ref.current.visible = L > 0.01;
    const headLen = Math.min(0.3, L * 0.4);
    shaft.current.scale.y = Math.max(0.001, L - headLen);
    shaft.current.position.y = (L - headLen) / 2;
    head.current.position.y = L - headLen / 2;
    head.current.scale.setScalar(Math.max(0.2, headLen / 0.3));
  });
  return (
    <group ref={ref} quaternion={quaternion}>
      <mesh ref={shaft} userData={{ simEntity: true }}>
        <cylinderGeometry args={[0.04, 0.04, 1, 12]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh ref={head} userData={{ simEntity: true }}>
        <coneGeometry args={[0.1, 0.3, 16]} />
        <meshStandardMaterial color={color} />
      </mesh>
    </group>
  );
}

/* ---------- behaviours and model edits, every frame ---------- */

function Runner({ sim, ctx }: { sim: Sim; ctx: Ctx }) {
  const { effects } = ctx;
  const acc = useRef(new Map<string, number>());
  const lights = useRef(new Map<string, T.PointLight>());
  const explode = useRef(new Map<string, { target: T.Object3D; items: { o: T.Object3D; dir: T.Vector3 }[] }>());
  const tmp = useMemo(() => ({ v: new T.Vector3(), w: new T.Vector3(), c: new T.Color(), box: new T.Box3() }), []);
  // Behaviours removed from the scene drop their lights.
  useEffect(() => {
    const live = new Set(sim.behaviours.map((b) => b.id));
    for (const [id, light] of lights.current)
      if (!live.has(id)) {
        light.removeFromParent();
        lights.current.delete(id);
      }
    acc.current.clear();
    explode.current.clear();
  }, [sim.behaviours]);
  useEffect(() => () => {
    for (const light of lights.current.values()) light.removeFromParent();
  }, []);

  useFrame((_, rawDt) => {
    const { store } = ctx;
    const dt = store.playing ? Math.min(rawDt, 0.05) : 0;
    const add = (id: string, d: number) => {
      const v = (acc.current.get(id) ?? 0) + d;
      acc.current.set(id, v);
      return v;
    };
    // Static edits to models.
    for (const m of sim.modelEdits) {
      const o = find(m.target, ctx);
      if (!o) continue;
      const fx = effects.on(o);
      if (m.visible === false) fx.visible = false;
      if (m.color) fx.color = new T.Color(m.color);
      if (m.opacity !== undefined) fx.opacity = m.opacity;
      if (m.highlight) fx.emissive = { color: new T.Color(m.color ?? '#ffcc33'), intensity: 0.6 + 0.25 * Math.sin(store.time * 4) };
      if (m.offset) fx.offset.add(tmp.v.set(...m.offset));
      if (m.scale !== undefined) fx.scale.multiply(typeof m.scale === 'number' ? tmp.v.setScalar(m.scale) : tmp.v.set(...m.scale));
    }
    // Entities the teacher hid, and those shown only while a formula holds.
    for (const e of sim.entities)
      if (e.hidden || e.visibleWhen !== undefined) {
        const o = ctx.entities.get(e.id);
        if (o) effects.on(o).visible = !e.hidden && (e.visibleWhen === undefined || store.bool(e.visibleWhen, true));
      }
    for (const b of sim.behaviours) {
      if (b.type === 'flow' || b.type === 'emitter') continue;
      const o = find(b.target, ctx);
      const light = lights.current.get(b.id);
      if (!o || !store.bool(b.when, true)) {
        if (light) light.intensity = 0;
        continue;
      }
      run(b, o, effects.on(o));
    }
    effects.commit();

    function run(b: Exclude<SimBehaviour, { type: 'flow' | 'emitter' }>, o: T.Object3D, fx: ReturnType<Effects['on']>) {
      switch (b.type) {
        case 'spin': {
          const a = add(b.id, store.num(b.speed, 0.25) * Math.PI * 2 * dt);
          fx.rotate.setComponent(axisIndex[b.axis], fx.rotate.getComponent(axisIndex[b.axis]) + a);
          return;
        }
        case 'oscillate': {
          const phase = add(b.id, store.num(b.frequency, 0.5) * dt);
          const v = store.num(b.amplitude, 0.5) * Math.sin(phase * Math.PI * 2 + (b.phase ?? 0) * DEG);
          const i = axisIndex[b.axis];
          if (b.property === 'position') fx.offset.setComponent(i, fx.offset.getComponent(i) + v);
          else if (b.property === 'rotation') fx.rotate.setComponent(i, fx.rotate.getComponent(i) + v * DEG);
          else fx.scale.setComponent(i, fx.scale.getComponent(i) * (1 + v));
          return;
        }
        case 'orbit': {
          const a = add(b.id, store.num(b.speed, 0.1) * Math.PI * 2 * dt);
          tmp.v.set(Math.cos(a) * b.radius, 0, Math.sin(a) * b.radius);
          if (b.tilt) tmp.v.applyAxisAngle(new T.Vector3(1, 0, 0), b.tilt * DEG);
          fx.position = tmp.v.clone().add(tmp.w.set(...b.center));
          return;
        }
        case 'followPath': {
          const curve = ctx.curves.get(b.path);
          if (!curve) return;
          const L = Math.max(0.01, curve.getLength());
          const d = add(b.id, store.num(b.speed, 1) * dt);
          const u = (((d % L) + L) % L) / L;
          const world = curve.getPointAt(u);
          fx.position = o.parent ? o.parent.worldToLocal(world.clone()) : world;
          if (b.align) fx.lookAt = curve.getPointAt(Math.min(0.9999, u + 0.002));
          return;
        }
        case 'bind': {
          const target = store.num(b.value, b.property === 'scale' ? 1 : 0);
          const prev = acc.current.get(b.id);
          const k = b.smooth > 0 ? 1 - Math.exp(-Math.min(rawDt, 0.05) / (b.smooth / 3)) : 1;
          const v = prev === undefined ? target : prev + (target - prev) * k;
          acc.current.set(b.id, v);
          const axes = b.axis === 'all' ? [0, 1, 2] : [axisIndex[b.axis]];
          for (const i of axes) {
            if (b.property === 'position') fx.offset.setComponent(i, fx.offset.getComponent(i) + v);
            else if (b.property === 'rotation') fx.rotate.setComponent(i, fx.rotate.getComponent(i) + v * DEG);
            else fx.scale.setComponent(i, fx.scale.getComponent(i) * v);
          }
          return;
        }
        case 'keyframes': {
          const keys = b.keys;
          const end = keys[keys.length - 1]!.t || 1;
          const t = b.loop ? store.time % end : Math.min(store.time, end);
          let v = keys[0]!.v;
          for (let i = 1; i < keys.length; i++)
            if (t <= keys[i]!.t) {
              const a = keys[i - 1]!,
                c = keys[i]!;
              v = a.v + (c.v - a.v) * ((t - a.t) / (c.t - a.t || 1));
              break;
            } else v = keys[i]!.v;
          const axes = b.axis === 'all' ? [0, 1, 2] : [axisIndex[b.axis]];
          for (const i of axes) {
            if (b.property === 'position') fx.offset.setComponent(i, fx.offset.getComponent(i) + v);
            else if (b.property === 'rotation') fx.rotate.setComponent(i, fx.rotate.getComponent(i) + v * DEG);
            else fx.scale.setComponent(i, fx.scale.getComponent(i) * v);
          }
          return;
        }
        case 'glow': {
          const intensity = Math.max(0, Math.min(3, store.num(b.intensity, 1)));
          fx.emissive = { color: tmp.c.set(b.color).clone(), intensity };
          if (b.light) {
            let light = lights.current.get(b.id);
            if (!light || light.parent !== o) {
              light?.removeFromParent();
              light = new T.PointLight(b.color, 0, 6, 2);
              o.add(light);
              lights.current.set(b.id, light);
            }
            light.intensity = intensity * 1.5;
          }
          return;
        }
        case 'pulse': {
          const phase = add(b.id, store.num(b.frequency, 1) * dt);
          const beat = Math.pow(Math.max(0, Math.sin(phase * Math.PI * 2)), 3);
          fx.scale.multiplyScalar(1 + store.num(b.amount, 0.1) * beat);
          return;
        }
        case 'colorBy': {
          const k = Math.max(0, Math.min(1, (store.num(b.value, 0) - b.min) / (b.max - b.min || 1)));
          fx.color = new T.Color(b.from).lerp(tmp.c.set(b.to), k);
          return;
        }
        case 'opacity':
          fx.opacity = Math.max(0, Math.min(1, store.num(b.value, 1)));
          return;
        case 'show':
          fx.visible = store.bool(b.value, true);
          return;
        case 'explode': {
          let cache = explode.current.get(b.id);
          if (!cache || cache.target !== o) {
            const center = tmp.box.setFromObject(o).getCenter(new T.Vector3());
            const items: { o: T.Object3D; dir: T.Vector3 }[] = [];
            o.traverse((n) => {
              if (n === o || !(n as T.Mesh).isMesh || !n.parent) return;
              const c = new T.Box3().setFromObject(n).getCenter(new T.Vector3());
              const worldDir = c.sub(center);
              const a = n.parent.worldToLocal(n.getWorldPosition(new T.Vector3()));
              const b2 = n.parent.worldToLocal(n.getWorldPosition(new T.Vector3()).add(worldDir));
              items.push({ o: n, dir: b2.sub(a) });
            });
            cache = { target: o, items: items.slice(0, 300) };
            explode.current.set(b.id, cache);
          }
          const amount = Math.max(0, Math.min(2, store.num(b.amount, 0.5)));
          for (const item of cache.items) effects.on(item.o).offset.addScaledVector(item.dir, amount);
          return;
        }
      }
    }
  });
  return null;
}

/* ---------- clicks on things in the scene ---------- */

function Clicks({ sim, ctx }: { sim: Sim; ctx: Ctx }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const latest = useRef({ sim, ctx, camera });
  latest.current = { sim, ctx, camera };
  useEffect(() => {
    const el = gl.domElement;
    let down: [number, number] | null = null;
    const ray = new T.Raycaster();
    const onDown = (e: PointerEvent) => {
      down = [e.clientX, e.clientY];
    };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const { sim, ctx, camera } = latest.current;
      const targets = [
        ...sim.interactions.map((i) => ({ ref: i.target, act: () => ctx.store.apply(i.set) })),
        ...sim.hotspots.map((h) => ({ ref: h.target, act: () => ctx.store.open(h.id) })),
      ];
      if (!targets.length) return;
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      let best: { d: number; act: () => void } | null = null;
      for (const t of targets) {
        const o = find(t.ref, ctx);
        if (!o || !o.visible) continue;
        const hit = ray.intersectObject(o, true).find((h) => h.object.visible);
        if (hit && (!best || hit.distance < best.d)) best = { d: hit.distance, act: t.act };
      }
      best?.act();
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
    };
  }, [gl]);
  return null;
}
