'use client';
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import { fillTemplate, PREFABS, type Formula, type PrefabSpec, type SimMaterial } from '@lessoncloud/types/scene';
import type { SimStore } from '../../lib/sim/runtime';
import { SceneLabel } from '../scene-label';
import css from './sim.module.css';

/**
 * How the ready-made components look and move. Their settings are listed in
 * packages/types/src/scene/prefabs.ts; settings marked `formula` are read every frame.
 */

/* ---------- shared helpers ---------- */

export type Param = (name: string) => number | boolean | string;
export type PrefabProps = { param: Param; num: (name: string) => number; store: SimStore };

/** Settings of one placed component: its own values over the defaults, formulas worked out live. */
export function useParam(spec: PrefabSpec, params: Record<string, Formula> | undefined, store: SimStore) {
  return useMemo(() => {
    const param: Param = (name) => {
      const p = spec.params[name];
      const v = params?.[name];
      if (!p) return 0;
      if (v === undefined) return p.default;
      if (p.type === 'text' || p.type === 'color') return typeof v === 'string' ? v : String(v);
      if (p.type === 'boolean') return store.bool(v, Boolean(p.default));
      return store.num(v, Number(p.default));
    };
    const num = (name: string) => Number(param(name)) || 0;
    return { param, num };
  }, [spec, params, store]);
}

export const PRESETS: Record<string, Partial<SimMaterial> & { transparent?: boolean }> = {
  plastic: { color: '#e5e7eb', roughness: 0.45, metalness: 0 },
  matte: { color: '#d1d5db', roughness: 0.9, metalness: 0 },
  metal: { color: '#b9c2c6', roughness: 0.32, metalness: 0.6 },
  copper: { color: '#c97a3a', roughness: 0.35, metalness: 0.6 },
  brass: { color: '#c9a54a', roughness: 0.35, metalness: 0.7 },
  // No reflection map in these scenes, so fully metallic surfaces would render black.
  chrome: { color: '#dfe5ea', roughness: 0.22, metalness: 0.55 },
  glass: { color: '#ffffff', roughness: 0.05, metalness: 0, opacity: 0.22 },
  water: { color: '#3ba7ff', roughness: 0.1, metalness: 0, opacity: 0.6 },
  wood: { color: '#8a6440', roughness: 0.8, metalness: 0 },
  rubber: { color: '#26282c', roughness: 0.95, metalness: 0 },
  skin: { color: '#f1b9a0', roughness: 0.7, metalness: 0 },
  glow: { color: '#ffd27a', roughness: 0.4, metalness: 0, emissiveIntensity: 1.5 },
  ice: { color: '#d9f1ff', roughness: 0.15, metalness: 0, opacity: 0.75 },
  rock: { color: '#7c7468', roughness: 1, metalness: 0 },
};

/** meshStandardMaterial props for a material spec. */
export function materialProps(m: SimMaterial | undefined, fallback = '#9aa6b2') {
  const preset = m?.preset ? PRESETS[m.preset] : undefined;
  const color = m?.color ?? preset?.color ?? fallback;
  const opacity = m?.opacity ?? preset?.opacity ?? 1;
  const glow = m?.preset === 'glow';
  return {
    color,
    roughness: m?.roughness ?? preset?.roughness ?? 0.55,
    metalness: m?.metalness ?? preset?.metalness ?? 0,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 0.9,
    emissive: m?.emissive ?? (glow ? color : '#000000'),
    emissiveIntensity: m?.emissiveIntensity ?? (glow ? (preset?.emissiveIntensity ?? 1) : 1),
    wireframe: m?.wireframe ?? false,
  };
}

let haloTexture: T.Texture | null = null;
function halo() {
  if (haloTexture || typeof document === 'undefined') return haloTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,240,200,1)');
  gr.addColorStop(0.2, 'rgba(255,200,110,.55)');
  gr.addColorStop(1, 'rgba(255,150,40,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  haloTexture = new T.CanvasTexture(c);
  return haloTexture;
}

/** A text pin that refreshes a few times a second (values in it may change). */
export function LiveText({ text, position, store, tone }: { text: () => string; position: [number, number, number]; store: SimStore; tone?: 'dark' | 'light' }) {
  const [value, setValue] = useState(text);
  const read = useRef(text);
  read.current = text;
  useEffect(() => {
    const id = setInterval(() => setValue(read.current()), 200);
    return () => clearInterval(id);
  }, [store]);
  const at = useMemo(() => new T.Vector3(...position), [position]);
  return (
    <SceneLabel position={at} xr={{ text: String(value) }}>
      <span className={tone === 'light' ? css.tagLight : css.tag}>{value}</span>
    </SceneLabel>
  );
}

function Rod({ from, to, r, children }: { from: [number, number, number]; to: [number, number, number]; r: number; children: ReactNode }) {
  const { position, quaternion, length } = useMemo(() => {
    const a = new T.Vector3(...from),
      b = new T.Vector3(...to);
    const d = b.clone().sub(a);
    return {
      position: a.clone().add(b).multiplyScalar(0.5),
      quaternion: new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize()),
      length: d.length(),
    };
  }, [from, to]);
  return (
    <mesh position={position} quaternion={quaternion}>
      <cylinderGeometry args={[r, r, length, 12]} />
      {children}
    </mesh>
  );
}
const Metal = () => <meshStandardMaterial {...materialProps({ preset: 'metal' })} />;
const Brass = () => <meshStandardMaterial {...materialProps({ preset: 'brass' })} />;
const Dark = () => <meshStandardMaterial color="#2a2f33" roughness={0.7} />;
const Glass = () => <meshStandardMaterial {...materialProps({ preset: 'glass' })} side={T.DoubleSide} />;

/** Spins a group about one axis at `speed()` turns per second. */
function useSpin(ref: React.RefObject<T.Object3D | null>, speed: () => number, axis: 'x' | 'y' | 'z', store: SimStore) {
  useFrame((_, dt) => {
    if (ref.current && store.playing) ref.current.rotation[axis] += speed() * Math.PI * 2 * Math.min(dt, 0.05);
  });
}

/* ---------- liquid (also the `liquid` entity kind) ---------- */

export function Liquid({
  shape,
  size,
  level,
  color,
  waves,
  store,
}: {
  shape: 'box' | 'cylinder';
  size: [number, number, number];
  level: () => number;
  color: string;
  waves?: boolean;
  store: SimStore;
}) {
  const ref = useRef<T.Mesh>(null);
  const smooth = useRef<number | null>(null);
  const [w, h, d] = size;
  useFrame((_, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    const target = Math.max(0.001, Math.min(1, level()));
    smooth.current = smooth.current === null ? target : smooth.current + (target - smooth.current) * Math.min(1, dt * 4);
    const bob = waves ? Math.sin(store.time * 2.2) * 0.012 : 0;
    const k = Math.max(0.001, smooth.current + bob);
    mesh.scale.y = k;
    mesh.position.y = (h * k) / 2;
  });
  return (
    <mesh ref={ref} userData={{ simEntity: true }}>
      {shape === 'box' ? <boxGeometry args={[w, h, d]} /> : <cylinderGeometry args={[w / 2, w / 2, h, 40]} />}
      <meshStandardMaterial color={color} roughness={0.15} metalness={0} transparent opacity={0.62} depthWrite={false} />
    </mesh>
  );
}

/* ---------- electricity ---------- */

function Battery({ param, num, store }: PrefabProps) {
  return (
    <group>
      <Rod from={[-0.75, 0, 0]} to={[0.4, 0, 0]} r={0.32}>
        <meshStandardMaterial color="#2e5fa8" roughness={0.45} />
      </Rod>
      <Rod from={[0.4, 0, 0]} to={[0.72, 0, 0]} r={0.32}>
        <meshStandardMaterial color="#d9a21a" roughness={0.45} />
      </Rod>
      <Rod from={[0.72, 0, 0]} to={[0.84, 0, 0]} r={0.11}>
        <Metal />
      </Rod>
      <Rod from={[-0.8, 0, 0]} to={[-0.75, 0, 0]} r={0.28}>
        <Metal />
      </Rod>
      <LiveText position={[0.78, 0.55, 0]} text={() => '+'} store={store} />
      <LiveText position={[-0.78, 0.55, 0]} text={() => '−'} store={store} />
      {param('showLabel') !== false && (
        <LiveText position={[0, 0.62, 0]} text={() => `${Math.round(num('volts') * 10) / 10} V`} store={store} />
      )}
    </group>
  );
}

function Bulb({ num, param }: PrefabProps) {
  const glass = useRef<T.MeshStandardMaterial>(null);
  const filament = useRef<T.MeshBasicMaterial>(null);
  const haloRef = useRef<T.Sprite>(null);
  const light = useRef<T.PointLight>(null);
  const b = useRef(0);
  const glowColor = String(param('color'));
  const helix = useMemo(() => {
    class Helix extends T.Curve<T.Vector3> {
      constructor() {
        super();
      }
      override getPoint(t: number, target = new T.Vector3()) {
        const a = t * Math.PI * 12;
        return target.set(-0.13 + 0.26 * t, 0.035 * Math.sin(a), 0.035 * Math.cos(a));
      }
    }
    return new T.TubeGeometry(new Helix(), 60, 0.011, 5);
  }, []);
  useFrame((_, dt) => {
    const target = Math.max(0, Math.min(1.5, num('brightness')));
    b.current += (target - b.current) * Math.min(1, dt * (target > b.current ? 8 : 3));
    const v = b.current,
      c = Math.min(1, v);
    filament.current?.color.setRGB(0.23 + 0.77 * Math.min(1, c * 1.6), 0.16 + 0.84 * c, 0.13 + 0.75 * c * c);
    if (glass.current) glass.current.emissiveIntensity = 0.55 * v;
    if (haloRef.current) {
      (haloRef.current.material as T.SpriteMaterial).opacity = Math.min(1, 0.95 * v);
      haloRef.current.scale.setScalar(0.5 + 1.6 * v);
    }
    if (light.current) light.current.intensity = 1.5 * v;
  });
  return (
    <group>
      <mesh position={[0, 0.04, 0]}>
        <cylinderGeometry args={[0.34, 0.38, 0.08, 20]} />
        <meshStandardMaterial color="#23282c" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.2, 0.24, 0.3, 18]} />
        <Dark />
      </mesh>
      {[0, 1, 2, 3].map((k) => (
        <mesh key={k} position={[0, 0.37 + k * 0.045, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.145, 0.018, 6, 18]} />
          <Metal />
        </mesh>
      ))}
      <mesh position={[0, 0.84, 0]} scale={[1, 1.08, 1]}>
        <sphereGeometry args={[0.4, 28, 20]} />
        <meshStandardMaterial ref={glass} color="#ffffff" transparent opacity={0.22} roughness={0.05} emissive={glowColor} emissiveIntensity={0} depthWrite={false} />
      </mesh>
      <Rod from={[-0.08, 0.5, 0]} to={[-0.13, 0.86, 0]} r={0.012}>
        <Metal />
      </Rod>
      <Rod from={[0.08, 0.5, 0]} to={[0.13, 0.86, 0]} r={0.012}>
        <Metal />
      </Rod>
      <mesh geometry={helix} position={[0, 0.86, 0]}>
        <meshBasicMaterial ref={filament} color="#3a2a22" />
      </mesh>
      <sprite ref={haloRef} position={[0, 0.86, 0]} scale={0.5}>
        <spriteMaterial map={halo()} color={glowColor} transparent blending={T.AdditiveBlending} depthWrite={false} opacity={0} />
      </sprite>
      <pointLight ref={light} position={[0, 0.86, 0]} color={glowColor} intensity={0} distance={6} decay={2} />
    </group>
  );
}

function Switch({ param }: PrefabProps) {
  const pivot = useRef<T.Group>(null);
  const a = useRef<number | null>(null);
  useFrame((_, dt) => {
    const target = param('closed') ? 0 : -1.05;
    a.current = a.current === null ? target : a.current + (target - a.current) * Math.min(1, dt * 7);
    if (pivot.current) pivot.current.rotation.z = a.current;
  });
  return (
    <group>
      <mesh position={[0, 0.05, 0]}>
        <boxGeometry args={[1.05, 0.1, 0.55]} />
        <meshStandardMaterial color="#1d2a33" roughness={0.6} />
      </mesh>
      {[-0.4, 0.4].map((x) => (
        <mesh key={x} position={[x, 0.23, 0]}>
          <boxGeometry args={[0.1, 0.26, 0.16]} />
          <Brass />
        </mesh>
      ))}
      <group ref={pivot} position={[0.4, 0.32, 0]}>
        <mesh position={[-0.43, 0, 0]}>
          <boxGeometry args={[0.86, 0.05, 0.07]} />
          <Brass />
        </mesh>
        <mesh position={[-0.92, 0.04, 0]}>
          <sphereGeometry args={[0.1, 14, 10]} />
          <meshStandardMaterial color="#d8423a" roughness={0.5} />
        </mesh>
      </group>
    </group>
  );
}

function Resistor({ num }: PrefabProps) {
  const body = useRef<T.MeshStandardMaterial>(null);
  useFrame(() => {
    if (body.current) body.current.emissiveIntensity = Math.max(0, Math.min(1, num('glow'))) * 1.2;
  });
  return (
    <group>
      <Rod from={[-0.6, 0, 0]} to={[0.6, 0, 0]} r={0.02}>
        <Metal />
      </Rod>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <capsuleGeometry args={[0.12, 0.45, 6, 16]} />
        <meshStandardMaterial ref={body} color="#d9c39a" roughness={0.6} emissive="#ff5a1f" emissiveIntensity={0} />
      </mesh>
      {['#8b4513', '#111111', '#e03c31', '#d4af37'].map((c, i) => (
        <mesh key={c} position={[-0.16 + i * 0.1, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.125, 0.125, 0.035, 16]} />
          <meshStandardMaterial color={c} />
        </mesh>
      ))}
    </group>
  );
}

function Meter({ num, param, store }: PrefabProps) {
  const needle = useRef<T.Group>(null);
  const v = useRef<number | null>(null);
  useFrame((_, dt) => {
    const min = num('min'),
      max = num('max') || 1;
    const k = Math.max(0, Math.min(1, (num('value') - min) / (max - min || 1)));
    v.current = v.current === null ? k : v.current + (k - v.current) * Math.min(1, dt * 5);
    if (needle.current) needle.current.rotation.z = 1.1 - v.current * 2.2;
  });
  return (
    <group>
      <mesh>
        <boxGeometry args={[0.9, 0.9, 0.25]} />
        <meshStandardMaterial color="#2b3440" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0, 0.13]}>
        <circleGeometry args={[0.36, 40]} />
        <meshStandardMaterial color="#f5f1e6" />
      </mesh>
      <group ref={needle} position={[0, -0.18, 0.14]}>
        <mesh position={[0, 0.22, 0]}>
          <boxGeometry args={[0.02, 0.44, 0.01]} />
          <meshStandardMaterial color="#d8423a" />
        </mesh>
      </group>
      <LiveText position={[0, -0.62, 0]} text={() => `${Math.round(num('value') * 100) / 100} ${String(param('symbol'))}`} store={store} />
    </group>
  );
}

function Led({ num, param }: PrefabProps) {
  const color = String(param('color'));
  const mat = useRef<T.MeshStandardMaterial>(null);
  const light = useRef<T.PointLight>(null);
  useFrame(() => {
    const b = Math.max(0, Math.min(1.5, num('brightness')));
    if (mat.current) mat.current.emissiveIntensity = b * 2;
    if (light.current) light.current.intensity = b * 0.8;
  });
  return (
    <group>
      <Rod from={[-0.08, 0, 0]} to={[-0.08, 0.25, 0]} r={0.012}>
        <Metal />
      </Rod>
      <Rod from={[0.08, 0, 0]} to={[0.08, 0.25, 0]} r={0.012}>
        <Metal />
      </Rod>
      <mesh position={[0, 0.35, 0]}>
        <capsuleGeometry args={[0.11, 0.14, 6, 16]} />
        <meshStandardMaterial ref={mat} color={color} transparent opacity={0.85} emissive={color} emissiveIntensity={0} />
      </mesh>
      <pointLight ref={light} position={[0, 0.4, 0]} color={color} intensity={0} distance={2} />
    </group>
  );
}

function Motor({ num, store }: PrefabProps) {
  const shaft = useRef<T.Group>(null);
  useSpin(shaft, () => num('speed'), 'x', store);
  return (
    <group>
      <Rod from={[-0.45, 0, 0]} to={[0.3, 0, 0]} r={0.3}>
        <meshStandardMaterial color="#8a96a3" metalness={0.6} roughness={0.35} />
      </Rod>
      <group ref={shaft} position={[0.3, 0, 0]}>
        <Rod from={[0, 0, 0]} to={[0.35, 0, 0]} r={0.04}>
          <Metal />
        </Rod>
        <mesh position={[0.36, 0.12, 0]}>
          <boxGeometry args={[0.04, 0.25, 0.06]} />
          <meshStandardMaterial color="#d8423a" />
        </mesh>
      </group>
    </group>
  );
}

/* ---------- fluids and lab ---------- */

function Tank({ num, param, store }: PrefabProps) {
  const w = num('width') || 2,
    h = num('height') || 1.5,
    d = num('depth') || 1.2;
  return (
    <group>
      <mesh position={[0, h / 2, 0]}>
        <boxGeometry args={[w, h, d]} />
        <Glass />
      </mesh>
      <Liquid shape="box" size={[w * 0.97, h, d * 0.97]} level={() => num('level')} color={String(param('liquid'))} waves store={store} />
    </group>
  );
}

function Vessel({ profile, levelHeight, radius, param, num, store }: PrefabProps & { profile: [number, number][]; levelHeight: number; radius: number }) {
  const geometry = useMemo(() => new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), 40), [profile]);
  return (
    <group>
      <mesh geometry={geometry}>
        <Glass />
      </mesh>
      <Liquid shape="cylinder" size={[radius * 1.9, levelHeight, radius * 1.9]} level={() => num('level')} color={String(param('liquid'))} store={store} />
    </group>
  );
}
const BEAKER: [number, number][] = [[0, 0], [0.38, 0], [0.4, 0.02], [0.4, 1], [0.44, 1.04]];
const FLASK: [number, number][] = [[0, 0], [0.44, 0], [0.46, 0.04], [0.14, 0.85], [0.14, 1.15], [0.17, 1.2]];
const TUBE: [number, number][] = [[0, 0], [0.06, 0.005], [0.1, 0.06], [0.11, 0.14], [0.11, 1.2], [0.13, 1.22]];
const Beaker = (p: PrefabProps) => <Vessel {...p} profile={BEAKER} levelHeight={0.95} radius={0.38} />;
const Flask = (p: PrefabProps) => <Vessel {...p} profile={FLASK} levelHeight={0.8} radius={0.3} />;
const TestTube = (p: PrefabProps) => <Vessel {...p} profile={TUBE} levelHeight={1.1} radius={0.1} />;

function Burner({ num, store }: PrefabProps) {
  const flame = useRef<T.Group>(null);
  useFrame(() => {
    const f = Math.max(0, Math.min(1.5, num('flame')));
    if (!flame.current) return;
    const flicker = 1 + Math.sin(store.time * 23) * 0.05 + Math.sin(store.time * 37) * 0.04;
    flame.current.scale.set(f, f * flicker, f);
    flame.current.visible = f > 0.01;
  });
  return (
    <group>
      <mesh position={[0, 0.04, 0]}>
        <cylinderGeometry args={[0.25, 0.28, 0.08, 24]} />
        <Dark />
      </mesh>
      <Rod from={[0, 0.08, 0]} to={[0, 0.75, 0]} r={0.06}>
        <Metal />
      </Rod>
      <group ref={flame} position={[0, 0.75, 0]}>
        <mesh position={[0, 0.2, 0]}>
          <coneGeometry args={[0.08, 0.4, 16]} />
          <meshStandardMaterial color="#4f8dff" emissive="#4f8dff" emissiveIntensity={2} transparent opacity={0.8} depthWrite={false} />
        </mesh>
        <mesh position={[0, 0.3, 0]}>
          <coneGeometry args={[0.12, 0.6, 16]} />
          <meshStandardMaterial color="#ff9a3c" emissive="#ff7a1a" emissiveIntensity={1.5} transparent opacity={0.45} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
}

function Tap({ num }: PrefabProps) {
  const handle = useRef<T.Group>(null);
  useFrame(() => {
    if (handle.current) handle.current.rotation.y = Math.max(0, Math.min(1, num('open'))) * Math.PI * 0.75;
  });
  return (
    <group>
      <Rod from={[-0.35, 0, 0]} to={[0.3, 0, 0]} r={0.07}>
        <meshStandardMaterial {...materialProps({ preset: 'chrome' })} />
      </Rod>
      <Rod from={[0.3, 0, 0]} to={[0.45, -0.1, 0]} r={0.06}>
        <meshStandardMaterial {...materialProps({ preset: 'chrome' })} />
      </Rod>
      <group ref={handle} position={[0, 0.12, 0]}>
        <Rod from={[0, 0, 0]} to={[0, 0.12, 0]} r={0.025}>
          <Metal />
        </Rod>
        <mesh position={[0, 0.14, 0]}>
          <boxGeometry args={[0.3, 0.04, 0.06]} />
          <meshStandardMaterial color="#d8423a" />
        </mesh>
      </group>
    </group>
  );
}

function Pump({ num, store }: PrefabProps) {
  const fan = useRef<T.Group>(null);
  useSpin(fan, () => num('speed'), 'z', store);
  return (
    <group>
      <mesh>
        <boxGeometry args={[0.8, 0.6, 0.5]} />
        <meshStandardMaterial color="#3d7ab8" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0, 0.26]}>
        <cylinderGeometry args={[0.24, 0.24, 0.02, 32]} />
        <meshStandardMaterial color="#1f2a36" />
      </mesh>
      <group ref={fan} position={[0, 0, 0.28]}>
        {[0, 1, 2, 3].map((k) => (
          <mesh key={k} rotation={[0, 0, (k * Math.PI) / 2]} position={[0, 0, 0]}>
            <boxGeometry args={[0.4, 0.06, 0.02]} />
            <meshStandardMaterial color="#e5e7eb" />
          </mesh>
        ))}
      </group>
      <Rod from={[-0.65, -0.1, 0]} to={[-0.4, -0.1, 0]} r={0.08}>
        <Metal />
      </Rod>
      <Rod from={[0, 0.3, 0]} to={[0, 0.5, 0]} r={0.08}>
        <Metal />
      </Rod>
    </group>
  );
}

/* ---------- mechanics ---------- */

function gearShape(teeth: number, radius: number) {
  const n = Math.max(6, Math.min(60, Math.round(teeth)));
  const shape = new T.Shape();
  const outer = radius * 1.1,
    inner = radius * 0.9;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2,
      step = (Math.PI * 2) / n;
    const pts: [number, number][] = [
      [inner, a0],
      [outer, a0 + step * 0.15],
      [outer, a0 + step * 0.45],
      [inner, a0 + step * 0.6],
    ];
    pts.forEach(([r, a], k) => {
      const x = Math.cos(a) * r,
        y = Math.sin(a) * r;
      if (i === 0 && k === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
  }
  const hole = new T.Path();
  hole.absarc(0, 0, radius * 0.18, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return shape;
}
function Gear({ num, param, store }: PrefabProps) {
  const ref = useRef<T.Group>(null);
  const teeth = num('teeth') || 16,
    radius = num('radius') || 0.5;
  const geometry = useMemo(() => {
    const g = new T.ExtrudeGeometry(gearShape(teeth, radius), { depth: 0.2, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -0.1);
    return g;
  }, [teeth, radius]);
  useSpin(ref, () => num('speed'), 'z', store);
  return (
    <group ref={ref}>
      <mesh geometry={geometry}>
        <meshStandardMaterial color={String(param('color'))} metalness={0.7} roughness={0.35} />
      </mesh>
    </group>
  );
}

function Pulley({ num, store }: PrefabProps) {
  const ref = useRef<T.Group>(null);
  const r = num('radius') || 0.4;
  useSpin(ref, () => num('speed'), 'z', store);
  return (
    <group ref={ref}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[r, r, 0.12, 40]} />
        <meshStandardMaterial color="#9aa6b2" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh>
        <torusGeometry args={[r, 0.035, 8, 48]} />
        <Dark />
      </mesh>
      <mesh position={[r * 0.6, 0, 0.07]}>
        <boxGeometry args={[r * 0.5, 0.05, 0.02]} />
        <meshStandardMaterial color="#d8423a" />
      </mesh>
    </group>
  );
}

function Spring({ num, param }: PrefabProps) {
  const ref = useRef<T.Group>(null);
  const coils = Math.max(2, Math.min(40, Math.round(num('coils') || 10)));
  const geometry = useMemo(() => {
    class Coil extends T.Curve<T.Vector3> {
      constructor() {
        super();
      }
      override getPoint(t: number, target = new T.Vector3()) {
        const a = t * Math.PI * 2 * coils;
        return target.set(0.18 * Math.cos(a), t, 0.18 * Math.sin(a));
      }
    }
    return new T.TubeGeometry(new Coil(), coils * 24, 0.025, 6);
  }, [coils]);
  useFrame(() => {
    if (ref.current) ref.current.scale.y = Math.max(0.05, num('length'));
  });
  return (
    <group ref={ref}>
      <mesh geometry={geometry}>
        <meshStandardMaterial color={String(param('color'))} metalness={0.8} roughness={0.3} />
      </mesh>
    </group>
  );
}

function Weight({ param, store }: PrefabProps) {
  return (
    <group>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.24, 0.24, 0.4, 32]} />
        <meshStandardMaterial color="#5b6470" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.5, 0]}>
        <torusGeometry args={[0.08, 0.02, 8, 20]} />
        <Metal />
      </mesh>
      <LiveText position={[0, 0.85, 0]} text={() => fillTemplate(String(param('label')), store.scope())} store={store} />
    </group>
  );
}

/* ---------- earth and space ---------- */

function Planet({ num, param }: PrefabProps) {
  const r = num('radius') || 0.5;
  return (
    <group>
      <mesh>
        <sphereGeometry args={[r, 40, 28]} />
        <meshStandardMaterial color={String(param('color'))} roughness={0.8} />
      </mesh>
      {param('rings') === true && (
        <mesh rotation={[Math.PI / 2.3, 0, 0]}>
          <ringGeometry args={[r * 1.35, r * 2.1, 64]} />
          <meshStandardMaterial color="#d9c79a" side={T.DoubleSide} transparent opacity={0.75} />
        </mesh>
      )}
    </group>
  );
}

function Sun({ num }: PrefabProps) {
  const r = num('radius') || 1;
  return (
    <group>
      <mesh>
        <sphereGeometry args={[r, 40, 28]} />
        <meshStandardMaterial color="#ffcf4a" emissive="#ffb000" emissiveIntensity={2} />
      </mesh>
      <sprite scale={r * 4}>
        <spriteMaterial map={halo()} color="#ffd27a" transparent blending={T.AdditiveBlending} depthWrite={false} />
      </sprite>
      <pointLight intensity={3} distance={0} decay={0} color="#fff2d0" />
    </group>
  );
}

function Cloud({ num, param }: PrefabProps) {
  const mats = useRef<T.MeshStandardMaterial[]>([]);
  const base = useMemo(() => new T.Color(String(param('color'))), [param]);
  const dark = useMemo(() => new T.Color('#5d6672'), []);
  useFrame(() => {
    const k = Math.max(0, Math.min(1, num('dark')));
    mats.current.forEach((m) => m?.color.copy(base).lerp(dark, k));
  });
  const puffs: [number, number, number, number][] = [
    [0, 0, 0, 0.5],
    [0.55, -0.08, 0.1, 0.38],
    [-0.55, -0.1, -0.05, 0.36],
    [0.2, 0.25, -0.1, 0.38],
    [-0.25, 0.18, 0.15, 0.34],
  ];
  return (
    <group>
      {puffs.map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]}>
          <sphereGeometry args={[r, 20, 14]} />
          <meshStandardMaterial ref={(m) => void (mats.current[i] = m!)} color={String(param('color'))} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

function Mountain({ param }: PrefabProps) {
  return (
    <group>
      <mesh position={[0, 1, 0]}>
        <coneGeometry args={[1.5, 2, 7]} />
        <meshStandardMaterial color={String(param('color'))} roughness={1} flatShading />
      </mesh>
      {param('snow') === true && (
        <mesh position={[0, 1.7, 0]}>
          <coneGeometry args={[0.46, 0.62, 7]} />
          <meshStandardMaterial color="#ffffff" roughness={0.9} flatShading />
        </mesh>
      )}
    </group>
  );
}

function Water({ num, param, store }: PrefabProps) {
  const w = num('width') || 6,
    d = num('depth') || 4;
  const geometry = useMemo(() => {
    const g = new T.PlaneGeometry(w, d, Math.ceil(w * 6), Math.ceil(d * 6));
    g.rotateX(-Math.PI / 2);
    return g;
  }, [w, d]);
  useFrame(() => {
    const pos = geometry.attributes.position as T.BufferAttribute;
    const t = store.time;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        z = pos.getZ(i);
      pos.setY(i, Math.sin(x * 1.6 + t * 1.5) * 0.04 + Math.cos(z * 2.1 + t * 1.1) * 0.03);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  });
  // Sits a little above where it's placed so its waves never dip under the ground grid.
  return (
    <mesh geometry={geometry} position={[0, 0.09, 0]}>
      <meshStandardMaterial color={String(param('color'))} roughness={0.15} metalness={0.1} transparent opacity={0.8} />
    </mesh>
  );
}

function Tree({ param }: PrefabProps) {
  return (
    <group>
      <Rod from={[0, 0, 0]} to={[0, 0.8, 0]} r={0.1}>
        <meshStandardMaterial color="#7a5232" roughness={0.9} />
      </Rod>
      <mesh position={[0, 1.2, 0]}>
        <icosahedronGeometry args={[0.55, 1]} />
        <meshStandardMaterial color={String(param('color'))} roughness={0.9} flatShading />
      </mesh>
    </group>
  );
}

function Cell({ param }: PrefabProps) {
  return (
    <group>
      <mesh scale={[1, 0.6, 1]}>
        <sphereGeometry args={[0.6, 32, 24]} />
        <meshStandardMaterial color={String(param('color'))} transparent opacity={0.55} roughness={0.4} depthWrite={false} />
      </mesh>
      <mesh position={[0.1, 0, 0.05]}>
        <sphereGeometry args={[0.2, 24, 16]} />
        <meshStandardMaterial color={String(param('nucleus'))} roughness={0.5} />
      </mesh>
    </group>
  );
}

const COMPONENTS: Record<keyof typeof PREFABS, ComponentType<PrefabProps>> = {
  battery: Battery,
  bulb: Bulb,
  switch: Switch,
  resistor: Resistor,
  meter: Meter,
  led: Led,
  motor: Motor,
  tank: Tank,
  beaker: Beaker,
  flask: Flask,
  testTube: TestTube,
  burner: Burner,
  tap: Tap,
  pump: Pump,
  gear: Gear,
  pulley: Pulley,
  spring: Spring,
  weight: Weight,
  planet: Planet,
  sun: Sun,
  cloud: Cloud,
  mountain: Mountain,
  water: Water,
  tree: Tree,
  cell: Cell,
};

/** One placed component, or a marker when the name is unknown. */
export function Prefab({ name, params, store }: { name: string; params?: Record<string, Formula>; store: SimStore }) {
  const known = Object.prototype.hasOwnProperty.call(PREFABS, name);
  const spec = (known ? PREFABS[name as keyof typeof PREFABS] : { about: '', size: [1, 1, 1], params: {} }) as PrefabSpec;
  const { param, num } = useParam(spec, params, store);
  const Component = known ? COMPONENTS[name as keyof typeof PREFABS] : null;
  if (!Component)
    return (
      <mesh>
        <boxGeometry args={[0.6, 0.6, 0.6]} />
        <meshStandardMaterial color="#9aa1b5" wireframe />
      </mesh>
    );
  return <Component param={param} num={num} store={store} />;
}
