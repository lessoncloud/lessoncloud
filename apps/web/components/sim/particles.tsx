'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import type { SimBehaviour } from '@lessoncloud/types/scene';
import type { SimStore } from '../../lib/sim/runtime';

/**
 * Particles for simulations: `flow` (along a path: current, water, blood, air) and `emitter`
 * (smoke, steam, bubbles, sparks, rain, snow, dust, gas, fire, a stream of water). One small shader
 * draws every particle look, with size and fade per particle.
 */

const SHAPES = { dot: 0, electron: 0, spark: 1, droplet: 2, cell: 3, bubble: 4, soft: 5, dash: 2, arrow: 2 } as const;
type ShapeName = keyof typeof SHAPES;

const vertex = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;
  uniform float uHalfHeight;
  void main() {
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float ortho = projectionMatrix[3][3];
    float dist = mix(-mv.z, 1.0, ortho);
    gl_PointSize = max(1.0, aSize * projectionMatrix[1][1] * uHalfHeight / dist);
  }
`;
const fragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform int uShape;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float a;
    vec3 c = uColor;
    if (uShape == 0) { a = pow(1.0 - r, 1.6); c = mix(uColor, vec3(1.0), pow(1.0 - r, 4.0)); }
    else if (uShape == 1) { a = pow(1.0 - r, 3.0); c = mix(uColor, vec3(1.0), pow(1.0 - r, 2.0)); }
    else if (uShape == 2) { a = smoothstep(1.0, 0.75, r); c = uColor * (0.85 + 0.3 * (1.0 - r)); }
    else if (uShape == 3) { a = smoothstep(1.0, 0.85, r); c = uColor * mix(0.7, 1.0, smoothstep(0.2, 0.7, r)); }
    else if (uShape == 4) { a = smoothstep(1.0, 0.9, r) * (0.25 + 0.75 * smoothstep(0.6, 0.95, r)); c = mix(uColor, vec3(1.0), 0.3); }
    else { a = (1.0 - r) * (1.0 - r); }
    gl_FragColor = vec4(c, a * vAlpha * uOpacity);
  }
`;

function useParticleMaterial(color: string, shape: ShapeName, additive: boolean) {
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const material = useMemo(
    () =>
      new T.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        blending: additive ? T.AdditiveBlending : T.NormalBlending,
        uniforms: {
          uColor: { value: new T.Color(color) },
          uOpacity: { value: 1 },
          uShape: { value: SHAPES[shape] },
          uHalfHeight: { value: 300 },
        },
      }),
    [additive, color, shape],
  );
  useEffect(() => {
    material.uniforms.uHalfHeight!.value = (size.height * dpr) / 2;
  }, [material, size.height, dpr]);
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

function useBuffers(count: number) {
  return useMemo(() => {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aSize', new T.BufferAttribute(new Float32Array(count), 1));
    geometry.setAttribute('aAlpha', new T.BufferAttribute(new Float32Array(count), 1));
    geometry.boundingSphere = new T.Sphere(new T.Vector3(), 1e4);
    return geometry;
  }, [count]);
}

/* ---------- flow along a path ---------- */

type Flow = Extract<SimBehaviour, { type: 'flow' }>;
export function FlowParticles({ b, curve, store }: { b: Flow; curve: T.Curve<T.Vector3>; store: SimStore }) {
  const length = useMemo(() => Math.max(0.01, curve.getLength()), [curve]);
  const count = Math.min(800, Math.max(2, Math.ceil(length / b.spacing)));
  const gap = length / count;
  const additive = b.particle === 'dot' || b.particle === 'spark' || b.particle === 'electron';
  const material = useParticleMaterial(b.color, b.particle, additive);
  const geometry = useBuffers(count);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const offset = useRef(0);
  const opacity = useRef(1);
  const arrows = useRef<T.InstancedMesh>(null);
  const tmp = useMemo(() => ({ p: new T.Vector3(), q: new T.Quaternion(), m: new T.Matrix4(), up: new T.Vector3(0, 1, 0), s: new T.Vector3() }), []);
  const oriented = b.particle === 'arrow' || b.particle === 'dash';
  useFrame((_, dt) => {
    const on = store.bool(b.when, true);
    const speed = on ? store.num(b.speed, 1) : 0;
    if (store.playing) offset.current += speed * Math.min(dt, 0.05);
    const target = on ? Math.max(0, Math.min(1, store.num(b.opacity, 1))) : 0;
    opacity.current += (target - opacity.current) * Math.min(1, dt * 5);
    material.uniforms.uOpacity!.value = opacity.current;
    const pos = geometry.attributes.position as T.BufferAttribute;
    const size = geometry.attributes.aSize as T.BufferAttribute;
    const alpha = geometry.attributes.aAlpha as T.BufferAttribute;
    for (let i = 0; i < count; i++) {
      const d = (((offset.current + i * gap) % length) + length) % length;
      curve.getPointAt(d / length, tmp.p);
      pos.setXYZ(i, tmp.p.x, tmp.p.y, tmp.p.z);
      size.setX(i, oriented ? 0 : b.size);
      alpha.setX(i, 1);
      if (oriented && arrows.current) {
        const tangent = curve.getTangentAt(d / length).normalize();
        if (speed < 0) tangent.negate();
        tmp.q.setFromUnitVectors(tmp.up, tangent);
        const k = b.size * (b.particle === 'dash' ? 0.6 : 1);
        tmp.s.set(k, k * (b.particle === 'dash' ? 2.2 : 1), k);
        tmp.m.compose(tmp.p, tmp.q, tmp.s);
        arrows.current.setMatrixAt(i, tmp.m);
      }
    }
    pos.needsUpdate = size.needsUpdate = alpha.needsUpdate = true;
    if (arrows.current) {
      arrows.current.instanceMatrix.needsUpdate = true;
      (arrows.current.material as T.MeshStandardMaterial).opacity = opacity.current;
      arrows.current.visible = opacity.current > 0.01;
    }
  });
  return (
    <>
      <points geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />
      {oriented && (
        <instancedMesh ref={arrows} args={[undefined, undefined, count]} frustumCulled={false}>
          {b.particle === 'arrow' ? <coneGeometry args={[0.35, 0.8, 12]} /> : <capsuleGeometry args={[0.18, 0.5, 4, 8]} />}
          <meshStandardMaterial color={b.color} emissive={b.color} emissiveIntensity={0.4} transparent />
        </instancedMesh>
      )}
    </>
  );
}

/* ---------- emitters ---------- */

type Emitter = Extract<SimBehaviour, { type: 'emitter' }>;
const KIND: Record<
  Emitter['kind'],
  { dir: [number, number, number]; gravity: number; grow: number; color: string; shape: ShapeName; additive: boolean; wobble: number; fadeIn: number }
> = {
  smoke: { dir: [0, 1, 0], gravity: -0.15, grow: 2.2, color: '#8a8f98', shape: 'soft', additive: false, wobble: 0.3, fadeIn: 0.15 },
  steam: { dir: [0, 1, 0], gravity: -0.2, grow: 2.5, color: '#f2f5f8', shape: 'soft', additive: false, wobble: 0.25, fadeIn: 0.1 },
  bubbles: { dir: [0, 1, 0], gravity: -0.4, grow: 0.3, color: '#cfeaff', shape: 'bubble', additive: false, wobble: 0.4, fadeIn: 0.05 },
  sparks: { dir: [0, 1, 0], gravity: 3, grow: -0.6, color: '#ffb347', shape: 'spark', additive: true, wobble: 0, fadeIn: 0 },
  rain: { dir: [0, -1, 0], gravity: 4, grow: 0, color: '#6fb6ff', shape: 'droplet', additive: false, wobble: 0, fadeIn: 0.05 },
  snow: { dir: [0, -1, 0], gravity: 0.1, grow: 0, color: '#ffffff', shape: 'droplet', additive: false, wobble: 0.5, fadeIn: 0.1 },
  dust: { dir: [0, 0.2, 0], gravity: 0, grow: 0.5, color: '#b9a27a', shape: 'soft', additive: false, wobble: 0.6, fadeIn: 0.2 },
  gas: { dir: [0, 0.3, 0], gravity: 0, grow: 1.5, color: '#a5e887', shape: 'soft', additive: false, wobble: 0.6, fadeIn: 0.2 },
  fire: { dir: [0, 1, 0], gravity: -1.2, grow: -0.7, color: '#ff8a2a', shape: 'dot', additive: true, wobble: 0.3, fadeIn: 0.05 },
  stream: { dir: [0, -1, 0], gravity: 6, grow: 0, color: '#58b4ff', shape: 'droplet', additive: false, wobble: 0, fadeIn: 0 },
};

const GROUND = -1.02;

export function EmitterParticles({
  b,
  store,
  origin,
}: {
  b: Emitter;
  store: SimStore;
  /** World position of `at`, read each frame; null uses `position`. */
  origin: () => T.Vector3 | null;
}) {
  const kind = KIND[b.kind];
  const maxRate = typeof b.rate === 'number' ? b.rate : 200;
  const count = Math.min(900, Math.max(8, Math.ceil(maxRate * b.life * 1.1)));
  const material = useParticleMaterial(b.color ?? kind.color, kind.shape, kind.additive);
  const geometry = useBuffers(count);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const sim = useMemo(
    () => ({ p: new Float32Array(count * 3), v: new Float32Array(count * 3), age: new Float32Array(count).fill(1e9), next: 0, carry: 0 }),
    [count],
  );
  const dir = useMemo(() => new T.Vector3(...(b.direction ?? kind.dir)).normalize(), [b.direction, kind.dir]);
  const base = useMemo(() => new T.Vector3(), []);
  useFrame((_, rawDt) => {
    const dt = store.playing ? Math.min(rawDt, 0.05) : 0;
    const on = store.bool(b.when, true);
    const rate = on ? Math.max(0, store.num(b.rate, 30)) : 0;
    base.copy(origin() ?? new T.Vector3(...(b.position ?? [0, 0, 0])));
    sim.carry += rate * dt;
    const area = b.area ?? [0, 0, 0];
    while (sim.carry >= 1) {
      sim.carry -= 1;
      const i = sim.next;
      sim.next = (sim.next + 1) % count;
      sim.age[i] = 0;
      sim.p[i * 3] = base.x + (Math.random() - 0.5) * area[0];
      sim.p[i * 3 + 1] = base.y + (Math.random() - 0.5) * area[1];
      sim.p[i * 3 + 2] = base.z + (Math.random() - 0.5) * area[2];
      const s = b.speed * (0.8 + Math.random() * 0.4);
      sim.v[i * 3] = (dir.x + (Math.random() - 0.5) * 2 * b.spread) * s;
      sim.v[i * 3 + 1] = (dir.y + (Math.random() - 0.5) * 2 * b.spread) * s;
      sim.v[i * 3 + 2] = (dir.z + (Math.random() - 0.5) * 2 * b.spread) * s;
    }
    const pos = geometry.attributes.position as T.BufferAttribute;
    const size = geometry.attributes.aSize as T.BufferAttribute;
    const alpha = geometry.attributes.aAlpha as T.BufferAttribute;
    const t = store.time;
    for (let i = 0; i < count; i++) {
      const age = (sim.age[i]! += dt);
      const life = age / b.life;
      // Rain, snow, sparks and water streams stop at the ground (y = -1) instead of falling through it.
      if (life >= 1 || (kind.gravity > 0 && sim.p[i * 3 + 1]! < GROUND)) {
        size.setX(i, 0);
        alpha.setX(i, 0);
        continue;
      }
      sim.v[i * 3 + 1]! -= kind.gravity * dt;
      const w = kind.wobble * Math.sin(t * 3 + i * 1.7) * dt;
      sim.p[i * 3]! += sim.v[i * 3]! * dt + w;
      sim.p[i * 3 + 1]! += sim.v[i * 3 + 1]! * dt;
      sim.p[i * 3 + 2]! += sim.v[i * 3 + 2]! * dt + w * 0.6;
      pos.setXYZ(i, sim.p[i * 3]!, sim.p[i * 3 + 1]!, sim.p[i * 3 + 2]!);
      size.setX(i, Math.max(0.01, b.size * (1 + kind.grow * life)));
      const fadeIn = kind.fadeIn ? Math.min(1, life / kind.fadeIn) : 1;
      alpha.setX(i, fadeIn * (1 - life * life));
    }
    pos.needsUpdate = size.needsUpdate = alpha.needsUpdate = true;
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />;
}
