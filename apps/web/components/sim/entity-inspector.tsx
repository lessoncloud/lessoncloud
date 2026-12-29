'use client';
import { Trash2 } from 'lucide-react';
import { PREFABS, type PrefabSpec, type SceneOp, type SimEntity, type SimLayer } from '@lessoncloud/types/scene';
import { materialProps } from './prefabs';
import { placedBy } from './sim-layer';
import css from '../experience-studio.module.css';

type Vec = [number, number, number];

/** X, Y and Z boxes that save when the person leaves the box or presses Enter. */
export function VecFields({
  id,
  name,
  value,
  factor = 1,
  step = 0.1,
  max = 1000,
  positive,
  onChange,
}: {
  id: string;
  name: string;
  value: Vec;
  /** Shown value = stored value × factor (radians shown as degrees). */
  factor?: number;
  step?: number;
  max?: number;
  positive?: boolean;
  onChange: (next: Vec) => void;
}) {
  return (
    <div>
      {name}
      <div className={css.xyz}>
        {value.map((n, i) => (
          <label key={i}>
            {'XYZ'[i]}
            <input
              type="number"
              step={step}
              key={id + ':' + n}
              defaultValue={Number((n * factor).toFixed(3))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              onBlur={(e) => {
                const next = e.target.valueAsNumber;
                const shown = Number((n * factor).toFixed(3));
                if (next === shown) return;
                if (!Number.isFinite(next) || Math.abs(next) > max || (positive && next <= 0)) {
                  e.target.value = String(shown);
                  return;
                }
                const all = [...value] as Vec;
                all[i] = next / factor;
                onChange(all);
              }}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

export function ColourField({ name = 'Colour', value, onChange }: { name?: string; value: string; onChange: (color: string) => void }) {
  return (
    <label>
      {name}
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

/** Every colour of an object that can be changed, with how to save it. */
function colours(e: SimEntity): { name: string; value: string; set: (color: string) => Record<string, unknown> }[] {
  if (e.kind === 'prefab') {
    const spec = (PREFABS as Record<string, PrefabSpec>)[e.prefab ?? ''];
    return Object.entries(spec?.params ?? {}).flatMap(([key, p]) => {
      if (p.type !== 'color') return [];
      const own = e.params?.[key];
      return {
        name: p.about === 'Main colour' ? 'Colour' : p.about,
        value: isHex(own) ? own : String(p.default),
        set: (color: string) => ({ params: { ...e.params, [key]: color } }),
      };
    });
  }
  if (e.kind === 'group' || e.kind === 'label') return [];
  // These three are drawn without the material presets.
  const plain = { arrow: '#ef4444', liquid: '#3ba7ff', line: '#475569' }[e.kind as string];
  const list = [
    {
      name: 'Colour',
      value: plain ? (e.material?.color ?? plain) : materialProps(e.material).color,
      set: (color: string) => ({ material: { ...e.material, color } }),
    },
  ];
  if (!plain && e.material?.emissive)
    list.push({
      name: 'Glow colour',
      value: e.material.emissive,
      set: (emissive: string) => ({ material: { ...e.material, emissive } as typeof e.material & { color: string } }),
    });
  return list;
}

/** The right-hand settings of one simulation object. */
export function EntityInspector({
  e,
  sim,
  kindName,
  apply,
  remove,
}: {
  e: SimEntity;
  sim: SimLayer;
  kindName: string;
  apply: (ops: SceneOp[]) => boolean;
  remove: () => void;
}) {
  const set = (patch: Record<string, unknown>) => void apply([{ op: 'update', kind: 'entity', id: e.id, set: patch }]);
  const { orbit, path } = placedBy(sim, e.id);
  const scale = typeof e.scale === 'number' ? ([e.scale, e.scale, e.scale] as Vec) : (e.scale ?? [1, 1, 1]);
  const paints = colours(e);
  const targets = sim.behaviours.filter((b) => 'target' in b && b.target === e.id);
  const recoloured = targets.some((b) => b.type === 'colorBy');
  const notes = [
    path && 'It follows a path, so its place comes from the path.',
    orbit && 'It moves in a circle. Moving it moves the middle of the circle.',
    (e.kind === 'tube' || e.kind === 'line') && 'Its shape follows a path. Moving it doesn’t move things that travel along that path.',
    recoloured && 'The simulation changes its colour while it runs, so a colour chosen here may not show.',
    !paints.length && (e.kind === 'group' ? 'This is a group. Choose an object inside it to change its colour.' : 'This object has no colour to change.'),
  ].filter(Boolean);
  return (
    <>
      <h3>
        Object{' '}
        <button title="Delete object" onClick={remove}>
          <Trash2 />
        </button>
      </h3>
      <fieldset>
        <input
          aria-label="Object name"
          placeholder={kindName}
          maxLength={120}
          value={e.name ?? ''}
          onChange={(ev) => set({ name: ev.target.value || null })}
        />
        <input
          aria-label="Label"
          placeholder="On-screen label"
          maxLength={80}
          value={e.label ?? ''}
          onChange={(ev) => set({ label: ev.target.value || null })}
        />
        {paints.map((c) => (
          <ColourField key={c.name} name={c.name} value={c.value} onChange={(color) => set(c.set(color))} />
        ))}
        {orbit ? (
          <VecFields
            id={e.id}
            name="middle of the circle"
            value={orbit.center}
            onChange={(center) => void apply([{ op: 'update', kind: 'behaviour', id: orbit.id, set: { center } }])}
          />
        ) : (
          !path && <VecFields id={e.id} name="position" value={e.position ?? [0, 0, 0]} onChange={(position) => set({ position })} />
        )}
        {!path?.align && (
          <VecFields id={e.id} name="rotation (°)" step={5} value={e.rotation ?? [0, 0, 0]} onChange={(rotation) => set({ rotation })} />
        )}
        <VecFields id={e.id} name="scale" positive value={scale} onChange={(next) => set({ scale: next })} />
      </fieldset>
      {notes.map((n) => (
        <p key={String(n)}>{n}</p>
      ))}
    </>
  );
}
