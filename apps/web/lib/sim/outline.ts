import * as T from 'three';
import type { Project } from '../experience-scene';

/**
 * What the AI needs to know about the scene's existing objects to change them: each object's id,
 * name, transform and world-space box, and the named pieces inside each model (with their boxes),
 * so it can recolour, move, animate or attach things to a specific piece.
 */
export type PieceOutline = { name: string; center: number[]; size: number[] };
export type PartOutline = {
  id: string;
  name: string;
  shape: string;
  label?: string;
  visible: boolean;
  position: number[];
  /** Degrees. */
  rotation: number[];
  scale: number[];
  color?: string;
  /** Built-in animation clips the model has. */
  clips: number;
  center?: number[];
  size?: number[];
  pieces: PieceOutline[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const v = (x: T.Vector3) => [r2(x.x), r2(x.y), r2(x.z)];
/** Exporter names like "Object_12" or "mesh_0" say nothing about what a piece is. */
const GENERIC = /^(object|mesh|node|group|primitive|geometry|sketchfab(_model)?|root(node)?|scene|gltf|defaultmaterial|material|polysurface|cube|sphere|cylinder|plane|rootnode|armature)[\s_.\-:]*\d*$/i;

export function meaningful(name: string) {
  return name.length > 1 && !GENERIC.test(name) && !/^[\d\s_.\-]+$/.test(name) && !/\.fbx$|\.obj$/i.test(name);
}

/**
 * Outline of every scene object. `root` is the group holding them (the editor's scene group);
 * `assets` gives each model's clips.
 */
export function sceneOutline(doc: Project, root: T.Object3D | null, assets: Record<string, T.Group>) {
  const parts: PartOutline[] = [];
  /** Every named piece per model, for checking edits (not only the ones shown to the AI). */
  const pieceNames: Record<string, string[]> = {};
  const box = new T.Box3();
  const c = new T.Vector3(),
    s = new T.Vector3();
  root?.updateWorldMatrix(true, true);
  for (const p of doc.parts) {
    const group = root?.children.find((o) => o.userData.partId === p.id);
    const item: PartOutline = {
      id: p.id,
      name: p.name,
      shape: p.shape,
      ...(p.label ? { label: p.label } : {}),
      visible: p.visible,
      position: p.position.map(r2),
      rotation: p.rotation.map((x) => r2((x * 180) / Math.PI)),
      scale: p.scale.map(r2),
      ...(p.shape !== 'Model' ? { color: p.color } : {}),
      clips: p.asset ? (assets[p.asset]?.animations.length ?? 0) : 0,
      pieces: [],
    };
    if (group) {
      box.setFromObject(group);
      if (!box.isEmpty()) {
        item.center = v(box.getCenter(c));
        item.size = v(box.getSize(s));
      }
      if (p.shape === 'Model') {
        const names: string[] = [];
        const seen = new Set<string>();
        group.traverse((o) => {
          const name = o.name;
          if (!name || seen.has(name) || o === group) return;
          seen.add(name);
          names.push(name);
          if (item.pieces.length >= 80 || !meaningful(name)) return;
          box.setFromObject(o);
          if (box.isEmpty()) return;
          item.pieces.push({ name, center: v(box.getCenter(c)), size: v(box.getSize(s)) });
        });
        pieceNames[p.id] = names.slice(0, 400);
      }
    }
    parts.push(item);
  }
  return { parts, pieceNames };
}
