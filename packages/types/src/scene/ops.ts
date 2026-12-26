import { z } from 'zod';
import {
  behaviour,
  caption,
  control,
  emptySim,
  entity,
  formula,
  hotspot,
  interaction,
  modelEdit,
  path,
  readout,
  simLayer,
  vec3,
  type SimLayer,
} from './schema';

/**
 * Changes to a scene, as the AI writes them: add, update or remove one thing at a time, so an edit
 * to an existing scene touches only what it should. The browser and the server apply them with the
 * same function (`applySceneOps`), so the server can check the result before the teacher sees it.
 */

export type Vec3 = [number, number, number];
/** The parts of a Scene Builder project the changes touch (apps/web/lib/experience-scene.ts). */
export type PartLike = {
  id: string;
  name: string;
  shape: string;
  color: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  visible: boolean;
  locked: boolean;
  label: string;
  source?: string;
  asset?: string;
  motion?: { clip: number; speed: number; delay: number; loop: 'once' | 'repeat' | 'bounce'; reverse: boolean; trigger: string };
};
export type ShotLike = {
  id?: string;
  title: string;
  note: string;
  question?: string;
  answer?: string;
  position: Vec3;
  target: Vec3;
  ortho: boolean;
  zoom: number;
  fov: number;
};
export type ProjectLike = {
  title: string;
  goal?: string;
  parts: PartLike[];
  shots: ShotLike[];
  sky: string;
  light: number;
  ambient: number;
  ground: boolean;
  sim?: SimLayer;
};

const KINDS = {
  entity: { key: 'entities', schema: entity },
  path: { key: 'paths', schema: path },
  behaviour: { key: 'behaviours', schema: behaviour },
  control: { key: 'controls', schema: control },
  interaction: { key: 'interactions', schema: interaction },
  hotspot: { key: 'hotspots', schema: hotspot },
  modelEdit: { key: 'modelEdits', schema: modelEdit },
} as const;
type Kind = keyof typeof KINDS;
const kind = z.enum(Object.keys(KINDS) as [Kind, ...Kind[]]);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const value = z.union([z.number().finite(), z.boolean()]);
const key = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,31}$/);

export const sceneOp = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), kind, item: z.record(z.unknown()) }),
  z.object({ op: z.literal('update'), kind, id: z.string().max(64), set: z.record(z.unknown()) }),
  z.object({ op: z.literal('remove'), kind: z.union([kind, z.literal('part'), z.literal('shot')]), id: z.string().max(64) }),
  z.object({ op: z.literal('setState'), values: z.record(key, value) }),
  z.object({ op: z.literal('setDerived'), values: z.record(key, formula.nullable()) }),
  z.object({ op: z.literal('removeState'), keys: z.array(key).max(60) }),
  z.object({ op: z.literal('setReadouts'), readouts: z.array(readout).max(8) }),
  z.object({ op: z.literal('setCaptions'), captions: z.array(caption).max(12) }),
  z.object({
    op: z.literal('updatePart'),
    id: z.string().max(64),
    set: z.object({
      name: z.string().max(120).optional(),
      label: z.string().max(80).optional(),
      position: vec3.optional(),
      /** Degrees. */
      rotation: vec3.optional(),
      scale: z.union([vec3, z.number().positive().max(1000)]).optional(),
      visible: z.boolean().optional(),
      color: hex.optional(),
      motion: z
        .object({
          clip: z.number().int().min(0).max(50).default(0),
          speed: z.number().min(0.1).max(4).default(1),
          loop: z.enum(['once', 'repeat', 'bounce']).default('repeat'),
          trigger: z.enum(['start', 'click']).default('start'),
        })
        .optional(),
    }),
  }),
  z.object({
    op: z.literal('addLibraryModel'),
    source: z.string().uuid(),
    name: z.string().max(120),
    position: vec3.default([0, 0, 0]),
    rotation: vec3.optional(),
    scale: z.union([vec3, z.number().positive().max(1000)]).optional(),
    label: z.string().max(80).optional(),
  }),
  z.object({
    op: z.literal('setScene'),
    set: z.object({
      title: z.string().max(200).optional(),
      goal: z.string().max(2000).optional(),
      sky: hex.optional(),
      ambient: z.number().min(0).max(6).optional(),
      light: z.number().min(0).max(6).optional(),
      ground: z.boolean().optional(),
    }),
  }),
  z.object({
    op: z.literal('addShot'),
    title: z.string().max(200),
    note: z.string().max(2000).default(''),
    question: z.string().max(400).optional(),
    answer: z.string().max(1200).optional(),
    position: vec3,
    target: vec3,
  }),
  z.object({ op: z.literal('clearSim') }),
]);
export type SceneOp = z.infer<typeof sceneOp>;
export const sceneOps = z.array(sceneOp).max(400);

const deg = (v: Vec3): Vec3 => v.map((d) => (d * Math.PI) / 180) as Vec3;
const asVec = (s: number | Vec3): Vec3 => (typeof s === 'number' ? [s, s, s] : s);
const zodMessage = (e: z.ZodError) =>
  e.issues
    .slice(0, 4)
    .map((i) => `${i.path.join('.') || 'value'}: ${i.message}`)
    .join('; ');
const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export type ApplyResult<P> = {
  project: P;
  /** A short line per applied change, for the "AI changed N things" summary. */
  changes: string[];
  /** Changes that could not be applied, with why. */
  errors: string[];
};

/** Everything that refers to `id` (as a target or a parent). */
function refersTo(ref: string | undefined, ids: Set<string>, parts: Set<string>) {
  if (!ref) return false;
  if (ids.has(ref)) return true;
  const m = /^part:([^#]+)/.exec(ref);
  return !!m && parts.has(m[1]!);
}

/** Removes entities (and their children) or parts, and everything that pointed at them. */
function prune(sim: SimLayer, entityIds: Set<string>, partIds: Set<string>) {
  // Children of removed entities go too (repeat until stable).
  for (let grew = true; grew; ) {
    grew = false;
    for (const e of sim.entities)
      if (!entityIds.has(e.id) && refersTo(e.parent, entityIds, partIds)) {
        entityIds.add(e.id);
        grew = true;
      }
  }
  const keep = <T extends { target?: string; at?: string }>(x: T) =>
    !refersTo(x.target, entityIds, partIds) && !refersTo(x.at, entityIds, partIds);
  return {
    ...sim,
    entities: sim.entities.filter((e) => !entityIds.has(e.id)),
    behaviours: sim.behaviours.filter((b) => keep(b as { target?: string; at?: string })),
    hotspots: sim.hotspots.filter(keep),
    interactions: sim.interactions.filter(keep),
    modelEdits: sim.modelEdits.filter(keep),
  };
}

/**
 * Applies changes in order. A change that doesn't fit (unknown id, wrong shape) is skipped and
 * reported in `errors`; the rest still apply.
 */
export function applySceneOps<P extends ProjectLike>(input: P, ops: SceneOp[]): ApplyResult<P> {
  let project: P = { ...input, parts: [...input.parts], shots: [...input.shots] };
  let sim: SimLayer = input.sim ? simLayer.parse(input.sim) : emptySim();
  const changes: string[] = [];
  const errors: string[] = [];
  ops.forEach((op, index) => {
    const where = `change ${index + 1} (${op.op})`;
    const fail = (why: string) => errors.push(`${where}: ${why}`);
    switch (op.op) {
      case 'add': {
        const { key: list, schema } = KINDS[op.kind];
        const parsed = (schema as z.ZodTypeAny).safeParse(op.item);
        if (!parsed.success) return fail(`${op.kind} is not valid: ${zodMessage(parsed.error)}`);
        const items = sim[list] as { id: string }[];
        if (items.some((x) => x.id === parsed.data.id))
          return fail(`a ${op.kind} with id "${parsed.data.id}" already exists; use update`);
        sim = { ...sim, [list]: [...items, parsed.data] };
        changes.push(`Added ${op.kind} ${parsed.data.name ? `“${parsed.data.name}”` : parsed.data.id}`);
        return;
      }
      case 'update': {
        const { key: list, schema } = KINDS[op.kind];
        const items = sim[list] as { id: string }[];
        const at = items.findIndex((x) => x.id === op.id);
        if (at < 0) return fail(`no ${op.kind} with id "${op.id}"`);
        const merged: Record<string, unknown> = { ...items[at] };
        for (const [k, v] of Object.entries(op.set)) {
          if (k === 'id') continue;
          if (v === null) delete merged[k];
          else merged[k] = v;
        }
        const parsed = (schema as z.ZodTypeAny).safeParse(merged);
        if (!parsed.success) return fail(`${op.kind} "${op.id}" would not be valid: ${zodMessage(parsed.error)}`);
        const next = [...items];
        next[at] = parsed.data;
        sim = { ...sim, [list]: next };
        changes.push(`Changed ${op.kind} ${op.id}`);
        return;
      }
      case 'remove': {
        if (op.kind === 'part') {
          if (!project.parts.some((p) => p.id === op.id)) return fail(`no part with id "${op.id}"`);
          project = { ...project, parts: project.parts.filter((p) => p.id !== op.id) };
          sim = prune(sim, new Set(), new Set([op.id]));
          changes.push(`Removed object ${op.id}`);
          return;
        }
        if (op.kind === 'shot') {
          if (!project.shots.some((s) => s.id === op.id)) return fail(`no camera view with id "${op.id}"`);
          project = { ...project, shots: project.shots.filter((s) => s.id !== op.id) };
          changes.push('Removed a camera view');
          return;
        }
        const { key: list } = KINDS[op.kind];
        const items = sim[list] as { id: string }[];
        if (!items.some((x) => x.id === op.id)) return fail(`no ${op.kind} with id "${op.id}"`);
        sim = { ...sim, [list]: items.filter((x) => x.id !== op.id) };
        if (op.kind === 'entity') sim = prune(sim, new Set([op.id]), new Set());
        changes.push(`Removed ${op.kind} ${op.id}`);
        return;
      }
      case 'setState':
        sim = { ...sim, state: { ...sim.state, ...op.values } };
        changes.push(`Set ${Object.keys(op.values).join(', ')}`);
        return;
      case 'setDerived': {
        const derived = { ...sim.derived };
        for (const [k, v] of Object.entries(op.values)) {
          if (v === null) delete derived[k];
          else derived[k] = v;
        }
        sim = { ...sim, derived };
        changes.push(`Formulas for ${Object.keys(op.values).join(', ')}`);
        return;
      }
      case 'removeState': {
        const state = { ...sim.state },
          derived = { ...sim.derived };
        for (const k of op.keys) {
          delete state[k];
          delete derived[k];
        }
        sim = { ...sim, state, derived };
        changes.push(`Removed ${op.keys.join(', ')}`);
        return;
      }
      case 'setReadouts':
        sim = { ...sim, readouts: op.readouts };
        changes.push('Updated meter readings');
        return;
      case 'setCaptions':
        sim = { ...sim, captions: op.captions };
        changes.push('Updated captions');
        return;
      case 'updatePart': {
        const at = project.parts.findIndex((p) => p.id === op.id);
        if (at < 0) return fail(`no part with id "${op.id}"`);
        const p = project.parts[at]!;
        const { rotation, scale, motion, ...rest } = op.set;
        const next: PartLike = {
          ...p,
          ...rest,
          ...(rotation ? { rotation: deg(rotation) } : {}),
          ...(scale !== undefined ? { scale: asVec(scale) } : {}),
          ...(motion ? { motion: { ...motion, delay: 0, reverse: false } } : {}),
        };
        const parts = [...project.parts];
        parts[at] = next;
        project = { ...project, parts };
        changes.push(`Changed ${p.name}`);
        return;
      }
      case 'addLibraryModel': {
        const part: PartLike = {
          id: newId(),
          name: op.name,
          shape: 'Model',
          color: '#7165ec',
          position: op.position,
          rotation: op.rotation ? deg(op.rotation) : [0, 0, 0],
          scale: op.scale !== undefined ? asVec(op.scale) : [1, 1, 1],
          visible: true,
          locked: false,
          label: op.label ?? '',
          source: op.source,
        };
        project = { ...project, parts: [...project.parts, part] };
        changes.push(`Added model “${op.name}”`);
        return;
      }
      case 'setScene':
        project = { ...project, ...op.set };
        changes.push('Changed scene settings');
        return;
      case 'addShot':
        project = {
          ...project,
          shots: [
            ...project.shots,
            {
              id: newId(),
              title: op.title,
              note: op.note,
              question: op.question,
              answer: op.answer,
              position: op.position,
              target: op.target,
              ortho: false,
              zoom: 1,
              fov: 42,
            },
          ],
        };
        changes.push(`Added camera view “${op.title}”`);
        return;
      case 'clearSim':
        sim = emptySim();
        changes.push('Cleared the simulation');
        return;
    }
  });
  const empty =
    !sim.entities.length &&
    !sim.paths.length &&
    !sim.behaviours.length &&
    !sim.modelEdits.length &&
    !sim.hotspots.length &&
    !sim.controls.length &&
    !Object.keys(sim.state).length;
  project = { ...project, sim: empty ? undefined : sim };
  return { project, changes, errors };
}
