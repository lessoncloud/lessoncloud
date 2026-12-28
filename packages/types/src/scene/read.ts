import type { SceneOp } from './ops';
import { ENTITY_KINDS } from './schema';

/**
 * Reads the AI's changes out of its text. It is asked for one JSON object per line, but it slips:
 * a bracket too many, a list around everything, one broken line. Every change that can be read is
 * kept, and the ones that can't are listed so the repair pass can ask for just those.
 */
export type SceneAnswer = { title?: string; summary: string; ops: unknown[]; unread: string[] };

type Json = Record<string, unknown>;

/** The end of the object that opens at `start`, or -1 when its brackets or quotes don't match up. */
function objectEnd(text: string, start: number) {
  const open: string[] = [];
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '\\') i++;
      else if (c === '"') quoted = false;
      else if (c === '\n') return -1;
    } else if (c === '"') quoted = true;
    else if (c === '{' || c === '[') open.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') {
      if (open.pop() !== c) return -1;
      if (!open.length) return i;
    }
  }
  return -1;
}

const COLLECTIONS = ['entity', 'path', 'behaviour', 'control', 'interaction', 'hotspot', 'modelEdit'];

/** Rewrites the slips whose meaning is plain; anything else is left for the checker to report. */
function tidy(op: Json): Json {
  const item = op.item as Json | undefined;
  const isItem = !!item && typeof item === 'object';
  // {"op":"behaviour","item":{…}} means add a behaviour.
  if (isItem && COLLECTIONS.includes(op.op as string)) return { ...op, op: 'add', kind: op.op };
  // {"op":"add","kind":"group","item":{…}} means add an entity of that kind.
  if (isItem && op.op === 'add' && (ENTITY_KINDS as readonly string[]).includes(op.kind as string))
    return { ...op, kind: 'entity', item: { kind: op.kind, ...item } };
  if (op.op === 'setState' && op.values && typeof op.values === 'object')
    return {
      ...op,
      // "t" is the clock and a null has no value: neither is something the learner changes.
      values: Object.fromEntries(Object.entries(op.values).filter(([k, v]) => k !== 't' && k !== 'pi' && v !== null)),
    };
  return op;
}

export function readSceneAnswer(text: string): SceneAnswer {
  const ops: Json[] = [];
  const unread: string[] = [];
  let title: string | undefined;
  let summary = '';
  const take = (value: Json) => {
    if (typeof value.op === 'string') {
      ops.push(value);
      return;
    }
    if (typeof value.title === 'string') title ??= value.title;
    if (typeof value.summary === 'string') summary ||= value.summary.slice(0, 500);
    if (Array.isArray(value.ops)) for (const op of value.ops) if (op && typeof op === 'object') take(op as Json);
  };
  for (let i = text.indexOf('{'); i >= 0; i = text.indexOf('{', i)) {
    const end = objectEnd(text, i);
    let value: Json | null = null;
    if (end > 0)
      try {
        value = JSON.parse(text.slice(i, end + 1)) as Json;
      } catch {
        value = null;
      }
    if (value) {
      take(value);
      i = end + 1;
      continue;
    }
    const line = text.slice(i, i + 160).split('\n')[0]!;
    if (/^\{\s*"op"\s*:/.test(line)) {
      // A broken change: skip its line, so its inner objects aren't mistaken for changes.
      unread.push(line);
      const next = text.slice(i + 1).search(/\n|\{\s*"op"\s*:/);
      if (next < 0) break;
      i += next + 1;
    } else {
      // The wrapper of a broken list: its name is still worth keeping.
      title ??= /"title"\s*:\s*"([^"\n]{1,120})"/.exec(line)?.[1];
      i += 1;
    }
  }
  // A value worked out by a formula isn't also something the learner sets.
  const derived = new Set(
    ops.flatMap((op) => (op.op === 'setDerived' && op.values && typeof op.values === 'object' ? Object.keys(op.values) : [])),
  );
  return {
    title,
    summary,
    unread,
    ops: ops.map((op) => {
      const clean = tidy(op);
      if (clean.op !== 'setState' || !clean.values) return clean;
      return { ...clean, values: Object.fromEntries(Object.entries(clean.values as Json).filter(([k]) => !derived.has(k))) };
    }),
  };
}

/**
 * Puts a repair on top of a first answer. The scene isn't built yet, so a change to something the
 * first answer added (added again, updated or removed) is made to that change itself.
 */
export function mergeSceneOps(first: readonly SceneOp[], fixes: readonly unknown[]): unknown[] {
  const merged: unknown[] = [...first];
  const find = (kind: unknown, id: unknown) =>
    merged.findIndex((op) => {
      const o = op as { op?: string; kind?: string; item?: Json };
      return o.op === 'add' && o.kind === kind && typeof id === 'string' && o.item?.id === id;
    });
  for (const fix of fixes) {
    const f = fix as { op?: string; kind?: string; id?: unknown; item?: Json; set?: Json };
    const at = f.op === 'add' ? find(f.kind, f.item?.id) : f.op === 'update' || f.op === 'remove' ? find(f.kind, f.id) : -1;
    if (at < 0) merged.push(fix);
    else if (f.op === 'add') merged[at] = fix;
    else if (f.op === 'remove') merged.splice(at, 1);
    else {
      const old = merged[at] as { item: Json };
      merged[at] = { ...old, item: { ...old.item, ...f.set } };
    }
  }
  return merged;
}
