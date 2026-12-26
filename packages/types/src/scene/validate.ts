import { BUILTIN_NAMES, FormulaError, formulaNames, sceneScope, templateFormulas } from './expr';
import type { ProjectLike } from './ops';
import { PREFABS, type PrefabSpec } from './prefabs';
import { LIMITS, type Formula, type SimLayer } from './schema';

/**
 * Finds what would break or misbehave in a scene's simulation layer: references to things that
 * don't exist, formulas that don't parse or use unknown names, unknown components or settings, and
 * scenes too heavy to animate smoothly. An empty list means the scene is fine.
 *
 * `nodes` lists the named pieces of each model part (`partId → names`), when known, so edits to a
 * model piece can be checked too.
 */
export function checkSim(project: ProjectLike, nodes: Record<string, string[]> = {}): string[] {
  const sim = project.sim;
  if (!sim) return [];
  const problems: string[] = [];
  const add = (message: string) => problems.length < 40 && problems.push(message);
  const entityIds = new Set(sim.entities.map((e) => e.id));
  const pathIds = new Set(sim.paths.map((p) => p.id));
  const partIds = new Set(project.parts.map((p) => p.id));
  const names = new Set([...Object.keys(sim.state), ...Object.keys(sim.derived), ...BUILTIN_NAMES]);

  const duplicates = (label: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) add(`Two ${label} share the id "${id}".`);
      seen.add(id);
    }
  };
  duplicates('entities', sim.entities.map((e) => e.id));
  duplicates('paths', sim.paths.map((p) => p.id));
  duplicates('behaviours', sim.behaviours.map((b) => b.id));
  duplicates('controls', sim.controls.map((c) => c.id));
  duplicates('hotspots', sim.hotspots.map((h) => h.id));
  for (const k of Object.keys(sim.derived))
    if (Object.prototype.hasOwnProperty.call(sim.state, k)) add(`"${k}" is both a state value and a formula; keep one.`);

  const checkTarget = (ref: string | undefined, where: string) => {
    if (!ref) return;
    const m = /^part:([^#]+)(?:#(.+))?$/.exec(ref);
    if (!m) {
      if (!entityIds.has(ref)) add(`${where}: no entity "${ref}".`);
      return;
    }
    if (!partIds.has(m[1]!)) add(`${where}: no scene object part:${m[1]}.`);
    else if (m[2] && nodes[m[1]!] && !nodes[m[1]!]!.includes(m[2]))
      add(`${where}: the model has no piece named "${m[2]}".`);
  };
  const checkFormula = (f: Formula | undefined, where: string) => {
    if (typeof f !== 'string') return;
    try {
      for (const n of formulaNames(f)) if (!names.has(n)) add(`${where}: formula "${f}" uses unknown name "${n}".`);
    } catch (e) {
      add(`${where}: ${e instanceof FormulaError ? e.message : 'formula does not parse'}.`);
    }
  };
  const checkTemplate = (text: string | undefined, where: string) => {
    if (text) for (const f of templateFormulas(text)) checkFormula(f, where);
  };

  // Derived formulas: names known and no loops.
  for (const [k, f] of Object.entries(sim.derived)) checkFormula(f, `formula ${k}`);
  try {
    const scope = sceneScope(sim.state, sim.derived, 0);
    for (const k of Object.keys(sim.derived)) {
      try {
        scope(k);
      } catch (e) {
        if (e instanceof FormulaError && /itself/.test(e.message)) add(`formula ${k}: ${e.message}.`);
      }
    }
  } catch {
    /* reported above */
  }

  // Entities.
  const parentOf = new Map(sim.entities.map((e) => [e.id, e.parent]));
  for (const e of sim.entities) {
    const where = `entity ${e.id}`;
    checkTarget(e.parent, where);
    // Parent loops.
    const seen = new Set([e.id]);
    for (let p = e.parent; p && entityIds.has(p); p = parentOf.get(p)) {
      if (seen.has(p)) {
        add(`${where}: its parents loop back to it.`);
        break;
      }
      seen.add(p);
    }
    if ((e.kind === 'tube' || e.kind === 'line') && (!e.path || !pathIds.has(e.path)))
      add(`${where}: ${e.kind} needs an existing path (got "${e.path ?? ''}").`);
    if ((e.kind === 'lathe' || e.kind === 'extrude') && !e.points?.length) add(`${where}: ${e.kind} needs points.`);
    if (e.kind === 'label' && !e.text) add(`${where}: label needs text.`);
    if (e.kind === 'prefab') {
      const spec = Object.prototype.hasOwnProperty.call(PREFABS, e.prefab ?? '') ? (PREFABS as Record<string, PrefabSpec>)[e.prefab!] : undefined;
      if (!spec) add(`${where}: unknown prefab "${e.prefab ?? ''}".`);
      else
        for (const [name, v] of Object.entries(e.params ?? {})) {
          const param = Object.prototype.hasOwnProperty.call(spec.params, name) ? spec.params[name] : undefined;
          if (!param) {
            add(`${where}: prefab ${e.prefab} has no setting "${name}".`);
            continue;
          }
          if (typeof v === 'string' && param.type !== 'text' && param.type !== 'color') {
            if (!param.formula) add(`${where}: setting "${name}" must be a plain ${param.type}.`);
            else checkFormula(v, `${where}.${name}`);
          } else if (param.type === 'color' && (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)))
            add(`${where}: setting "${name}" must be a #rrggbb colour.`);
          else if (param.type === 'text' && typeof v === 'string') checkTemplate(v, `${where}.${name}`);
        }
    }
    checkFormula(e.length, where);
    checkFormula(e.level, where);
    checkFormula(e.visibleWhen, where);
    checkTemplate(e.text, where);
  }

  // Behaviours.
  let particles = 0;
  const pathLength = (id: string) => {
    const p = sim.paths.find((x) => x.id === id);
    if (!p) return 0;
    let total = 0;
    const pts = p.closed ? [...p.points, p.points[0]!] : p.points;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(...pts[i]!.map((v, k) => v - pts[i - 1]![k]!));
    return total;
  };
  for (const b of sim.behaviours) {
    const where = `behaviour ${b.id} (${b.type})`;
    checkFormula(b.when, where);
    if ('target' in b) checkTarget(b.target, where);
    if ('path' in b && !pathIds.has(b.path)) add(`${where}: no path "${b.path}".`);
    for (const k of ['speed', 'opacity', 'rate', 'amplitude', 'frequency', 'value', 'intensity', 'amount'] as const)
      checkFormula((b as Record<string, Formula | undefined>)[k], where);
    if (b.type === 'flow') particles += Math.ceil(pathLength(b.path) / b.spacing);
    if (b.type === 'emitter') {
      checkTarget(b.at, where);
      if (!b.at && !b.position) add(`${where}: give it "at" or "position".`);
      particles += Math.ceil((typeof b.rate === 'number' ? b.rate : 60) * b.life);
    }
  }
  if (particles > LIMITS.particles)
    add(`Too many particles (${particles}; at most ${LIMITS.particles}). Use wider spacing, lower rates or shorter life.`);

  // Controls, clicks, hotspots, readouts, captions, model edits.
  const stateKeys = new Set(Object.keys(sim.state));
  for (const c of sim.controls) {
    const where = `control ${c.id}`;
    if (c.type !== 'button' && (!c.state || !stateKeys.has(c.state)))
      add(`${where}: needs "state" naming a state value (got "${c.state ?? ''}").`);
    if (c.type === 'button' && !c.set) add(`${where}: a button needs "set".`);
    if (c.type === 'select' && !c.options?.length) add(`${where}: a select needs options.`);
    if ((c.type === 'slider' || c.type === 'stepper') && (c.min === undefined || c.max === undefined))
      add(`${where}: needs min and max.`);
    for (const [k, f] of Object.entries(c.set ?? {})) {
      if (!stateKeys.has(k)) add(`${where}: sets unknown state "${k}".`);
      checkFormula(f, where);
    }
  }
  for (const i of sim.interactions) {
    checkTarget(i.target, `click ${i.id}`);
    for (const [k, f] of Object.entries(i.set)) {
      if (!stateKeys.has(k)) add(`click ${i.id}: sets unknown state "${k}".`);
      checkFormula(f, `click ${i.id}`);
    }
  }
  for (const h of sim.hotspots) checkTarget(h.target, `hotspot ${h.id}`);
  sim.readouts.forEach((r, i) => checkFormula(r.value, `reading ${i + 1}`));
  sim.captions.forEach((c, i) => {
    checkFormula(c.when, `caption ${i + 1}`);
    checkTemplate(c.text, `caption ${i + 1}`);
  });
  for (const m of sim.modelEdits) {
    checkTarget(m.target, `model edit ${m.id}`);
    if (m.target && !m.target.startsWith('part:')) add(`model edit ${m.id}: target must be part:<id> or part:<id>#<piece>.`);
  }
  return problems;
}

export type { SimLayer };
