'use client';
/**
 * Panels and tags inside VR and AR. Each is a canvas texture on a plane: one mesh per panel, so a
 * click (controller ray, hand pinch, Cardboard gaze or tap) is mapped to a button by where it lands.
 */
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as T from 'three';
import { XR_FONT, roundRect, tagTexture, wrap } from './canvas-text';
import { useXRMode } from './xr-context';

const W = 640;

type Hit = { x: number; y: number; w: number; h: number; act: () => void };
export type PanelButton = { label: string; act: () => void; active?: boolean; disabled?: boolean; wide?: boolean };

/** Lays out a panel top to bottom. Hosts describe their content with these calls on every redraw. */
export class PanelBuilder {
  y = 24;
  readonly hits: Hit[] = [];
  constructor(readonly ctx: CanvasRenderingContext2D) {}

  title(text: string) {
    const { ctx } = this;
    ctx.font = `800 34px ${XR_FONT}`;
    ctx.fillStyle = '#161b2e';
    for (const line of wrap(ctx, text, W - 56, 2)) {
      ctx.fillText(line, 28, this.y + 34);
      this.y += 42;
    }
    this.y += 8;
  }

  text(text: string, { size = 24, color = '#3d3f52', bold = false, lines = 6 } = {}) {
    const { ctx } = this;
    ctx.font = `${bold ? 700 : 500} ${size}px ${XR_FONT}`;
    ctx.fillStyle = color;
    for (const line of wrap(ctx, text, W - 56, lines)) {
      ctx.fillText(line, 28, this.y + size);
      this.y += size * 1.35;
    }
    this.y += 8;
  }

  /** A row of buttons sharing the width. */
  buttons(list: PanelButton[]) {
    const { ctx } = this;
    const gap = 10,
      h = 64;
    const units = list.reduce((n, b) => n + (b.wide ? 2 : 1), 0);
    const unit = (W - 56 - gap * (list.length - 1)) / units;
    let x = 28;
    for (const b of list) {
      const w = unit * (b.wide ? 2 : 1);
      roundRect(ctx, x, this.y, w, h, 14);
      ctx.fillStyle = b.disabled ? '#eceef3' : b.active ? '#5b4bdb' : '#f1efff';
      ctx.fill();
      ctx.font = `700 ${b.label.length > 10 ? 22 : 26}px ${XR_FONT}`;
      ctx.fillStyle = b.disabled ? '#9a9cab' : b.active ? '#ffffff' : '#3b2f9e';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.label, x + w / 2, this.y + h / 2 + 1);
      ctx.textAlign = 'start';
      ctx.textBaseline = 'alphabetic';
      if (!b.disabled) this.hits.push({ x, y: this.y, w, h, act: b.act });
      x += w + gap;
    }
    this.y += h + 14;
  }

  /** "Voltage   − 9 V +" */
  stepper(label: string, value: string, minus: (() => void) | null, plus: (() => void) | null) {
    const { ctx } = this;
    const h = 64,
      bw = 72;
    ctx.font = `600 24px ${XR_FONT}`;
    ctx.fillStyle = '#161b2e';
    ctx.fillText(label, 28, this.y + 40);
    const right = W - 28;
    const plusX = right - bw,
      minusX = right - bw * 2 - 120;
    for (const [x, sign, act] of [
      [minusX, '−', minus],
      [plusX, '+', plus],
    ] as const) {
      roundRect(ctx, x, this.y + 4, bw, h - 8, 12);
      ctx.fillStyle = act ? '#f1efff' : '#eceef3';
      ctx.fill();
      ctx.font = `800 34px ${XR_FONT}`;
      ctx.fillStyle = act ? '#3b2f9e' : '#9a9cab';
      ctx.textAlign = 'center';
      ctx.fillText(sign, x + bw / 2, this.y + 44);
      ctx.textAlign = 'start';
      if (act) this.hits.push({ x, y: this.y, w: bw, h, act });
    }
    ctx.font = `800 24px ${XR_FONT}`;
    ctx.fillStyle = '#3b2f9e';
    ctx.textAlign = 'center';
    ctx.fillText(value, minusX + bw + 60, this.y + 40);
    ctx.textAlign = 'start';
    this.y += h + 8;
  }

  readout(label: string, value: string) {
    const { ctx } = this;
    ctx.font = `500 23px ${XR_FONT}`;
    ctx.fillStyle = '#62646d';
    ctx.fillText(label, 28, this.y + 26);
    ctx.font = `800 24px ${XR_FONT}`;
    ctx.fillStyle = '#161b2e';
    ctx.textAlign = 'right';
    ctx.fillText(value, W - 28, this.y + 26);
    ctx.textAlign = 'start';
    this.y += 38;
  }

  divider() {
    this.ctx.fillStyle = '#e5e5e9';
    this.ctx.fillRect(28, this.y + 4, W - 56, 2);
    this.y += 18;
  }
}

/**
 * A floating panel. `build` is called again whenever `version` changes, and every `liveMs` when
 * given (for readings that move with time).
 */
export function XRPanel({
  build,
  version,
  liveMs,
  width = 0.62,
  position,
  rotation,
}: {
  build: (b: PanelBuilder) => void;
  version: unknown;
  liveMs?: number;
  width?: number;
  position: [number, number, number];
  rotation?: [number, number, number];
}) {
  const mesh = useRef<T.Mesh>(null);
  const hits = useRef<Hit[]>([]);
  const height = useRef(1);
  const scratch = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = 2000;
    return c;
  }, []);
  const out = useMemo(() => document.createElement('canvas'), []);
  const texture = useMemo(() => {
    const t = new T.CanvasTexture(out);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [out]);
  const material = useMemo(() => new T.MeshBasicMaterial({ map: texture, transparent: true, side: T.DoubleSide }), [texture]);
  const invalidate = useThree((s) => s.invalidate);
  const buildRef = useRef(build);
  buildRef.current = build;

  const draw = useMemo(
    () => () => {
      const ctx = scratch.getContext('2d')!;
      ctx.clearRect(0, 0, W, scratch.height);
      const b = new PanelBuilder(ctx);
      buildRef.current(b);
      const h = Math.min(scratch.height, Math.ceil(b.y + 12));
      out.width = W;
      out.height = h;
      const o = out.getContext('2d')!;
      roundRect(o, 0, 0, W, h, 28);
      o.fillStyle = 'rgba(255,255,255,0.96)';
      o.fill();
      o.drawImage(scratch, 0, 0, W, h, 0, 0, W, h);
      hits.current = b.hits;
      height.current = h;
      texture.needsUpdate = true;
      if (mesh.current) mesh.current.scale.set(width, (width * h) / W, 1);
      invalidate();
    },
    [scratch, out, texture, width, invalidate],
  );
  useEffect(draw, [draw, version]);
  useEffect(() => {
    if (!liveMs) return;
    const id = setInterval(draw, liveMs);
    return () => clearInterval(id);
  }, [draw, liveMs]);
  useEffect(() => () => {
    texture.dispose();
    material.dispose();
  }, [texture, material]);

  const press = (uv: T.Vector2 | undefined) => {
    if (!uv) return;
    const x = uv.x * W,
      y = (1 - uv.y) * height.current;
    const hit = hits.current.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
    if (hit) {
      hit.act();
      setTimeout(draw, 0);
    }
  };
  return (
    <mesh
      ref={mesh}
      position={position}
      rotation={rotation}
      material={material}
      userData={{ xrIgnore: true, gaze: (i: T.Intersection) => press(i.uv) }}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        press(e.uv);
      }}
    >
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}

/** A label or numbered pin that always faces the viewer, a fixed size in the world. */
export function XRTag({ text, active, onSelect, height = 0.06 }: { text: string; active?: boolean; onSelect?: () => void; height?: number }) {
  const group = useRef<T.Group>(null);
  const { camera: cardboard } = useXRMode();
  const { texture, aspect } = useMemo(() => tagTexture(text, active), [text, active]);
  useEffect(() => () => texture.dispose(), [texture]);
  const scale = useMemo(() => new T.Vector3(), []);
  const q = useMemo(() => new T.Quaternion(), []);
  useFrame(({ camera }) => {
    const g = group.current;
    if (!g?.parent) return;
    // Undo the content's own scale so the tag stays readable at any model size.
    g.parent.getWorldScale(scale);
    const s = height / (scale.y || 1);
    g.scale.set(s * aspect, s, s);
    (cardboard ?? camera).getWorldQuaternion(q);
    g.parent.getWorldQuaternion(g.quaternion).invert().multiply(q);
  });
  return (
    <group ref={group} userData={{ xrIgnore: true }}>
      <mesh
        userData={{ xrIgnore: true, gaze: onSelect ? () => onSelect() : undefined }}
        onClick={
          onSelect
            ? (e: ThreeEvent<MouseEvent>) => {
                e.stopPropagation();
                onSelect();
              }
            : undefined
        }
        renderOrder={10}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={texture} transparent depthTest={false} />
      </mesh>
    </group>
  );
}
