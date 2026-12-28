import { evaluate, sceneScope, type Value } from './expr';
import type { ProjectLike } from './ops';

/**
 * Sizes, positions and turns are plain numbers in the scene format; what changes them is a `bind`
 * behaviour. The AI may write a formula there directly (`"height": "L"`), which is easier to get
 * right than a second change. This turns each such formula into its value now plus the bind that
 * keeps it up to date.
 */
type Json = Record<string, unknown>;
type Bind = { property: 'position' | 'rotation' | 'scale'; axis: 'x' | 'y' | 'z' | 'all'; value: string };
const AXES = ['x', 'y', 'z'] as const;

const round = (n: number) => Math.round(n * 10_000) / 10_000;

/** Which directions a size field stretches the object in. */
function stretches(kind: unknown, field: string): Bind['axis'][] {
  if (field === 'height') return ['y'];
  if (field === 'radius') return kind === 'cylinder' || kind === 'cone' || kind === 'liquid' ? ['x', 'z'] : ['all'];
  if (field === 'depth') return ['z'];
  return ['all'];
}

export function lowerFormulas(ops: readonly unknown[], project: ProjectLike): unknown[] {
  const state: Record<string, Value> = { ...project.sim?.state };
  const derived: Record<string, string | number | boolean> = { ...project.sim?.derived };
  for (const op of ops as Json[]) {
    if (!op?.values || typeof op.values !== 'object') continue;
    if (op.op === 'setState') Object.assign(state, op.values);
    if (op.op === 'setDerived') Object.assign(derived, op.values);
  }
  const now = sceneScope(state, derived, 0);
  const kinds = new Map(project.sim?.entities.map((e) => [e.id, e.kind as unknown]));
  const existing = new Set(project.sim?.behaviours.map((b) => b.id));

  return (ops as Json[]).flatMap((op) => {
    const adding = op?.op === 'add';
    if (!op || op.kind !== 'entity' || !(adding || op.op === 'update')) return [op];
    const fields = (adding ? op.item : op.set) as Json | undefined;
    const id = adding ? fields?.id : op.id;
    if (!fields || typeof fields !== 'object' || typeof id !== 'string') return [op];
    const kind = fields.kind ?? kinds.get(id);
    if (adding) kinds.set(id, kind);

    const binds: Bind[] = [];
    /** The formula's value now, or null when it isn't one that works. `moves` is false for plain sums. */
    const read = (formula: unknown): { value: number; moves: boolean } | null => {
      if (typeof formula !== 'string') return null;
      try {
        const value = evaluate(formula, now);
        if (typeof value !== 'number' || !Number.isFinite(value)) return null;
        let moves = false;
        try {
          evaluate(formula, () => undefined);
        } catch {
          moves = true;
        }
        return { value: round(value), moves };
      } catch {
        return null;
      }
    };
    /** A size: its value now, and a stretch relative to it. */
    const size = (formula: unknown, axes: Bind['axis'][]) => {
      const got = read(formula);
      if (!got) return formula;
      // Something that starts at zero still needs a size to grow from.
      const base = got.value > 0 ? got.value : 1;
      if (got.moves || base !== got.value)
        for (const axis of axes) binds.push({ property: 'scale', axis, value: `(${formula as string}) / ${base}` });
      return base;
    };
    /** A position or turn: its value now, and the difference from it. */
    const place = (formula: unknown, property: 'position' | 'rotation', axis: Bind['axis']) => {
      const got = read(formula);
      if (!got) return formula;
      if (got.moves) binds.push({ property, axis, value: `(${formula as string}) - (${got.value})` });
      return got.value;
    };

    const next: Json = { ...fields };
    for (const field of ['radius', 'height', 'depth', 'thickness', 'scale'])
      if (typeof next[field] === 'string') next[field] = size(next[field], stretches(kind, field));
    for (const field of ['size', 'scale'])
      if (Array.isArray(next[field])) next[field] = next[field].map((v, i) => size(v, [AXES[i] ?? 'z']));
    for (const field of ['position', 'rotation'] as const)
      if (Array.isArray(next[field])) next[field] = next[field].map((v, i) => place(v, field, AXES[i] ?? 'z'));

    return [
      adding ? { ...op, item: next } : { ...op, set: next },
      ...binds.map((bind) => {
        const bindId = `${id.slice(0, 40)}_${bind.property}_${bind.axis}`;
        const item = { type: 'bind', target: id, ...bind, smooth: 0 };
        return existing.has(bindId)
          ? { op: 'update', kind: 'behaviour', id: bindId, set: item }
          : { op: 'add', kind: 'behaviour', item: { id: bindId, ...item } };
      }),
    ];
  });
}
