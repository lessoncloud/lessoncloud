import { z } from 'zod';

/**
 * The simulation layer of a Scene Builder scene (`project.sim`): shapes and ready-made components,
 * paths, the values the scene runs on and their formulas, behaviours (animations), controls,
 * hotspots, captions and edits to the scene's existing models.
 *
 * It is data only. The browser draws it; nothing in it is ever run as code. Formulas are worked out
 * by the safe evaluator in ./expr.ts. Coordinates are scene units (one grid square), Y is up, the
 * ground is at y = -1. Rotations are degrees.
 */

export const SIM_FORMAT_VERSION = 1;

export const LIMITS = {
  entities: 400,
  paths: 60,
  pathPoints: 200,
  behaviours: 120,
  controls: 16,
  hotspots: 24,
  modelEdits: 200,
  stateKeys: 60,
  particles: 4000,
} as const;

const finite = z.number().finite();
const coord = finite.min(-1000).max(1000);
export const vec3 = z.tuple([coord, coord, coord]);
const vec2 = z.tuple([coord, coord]);
export const simId = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_-]{0,47}$/, 'Use letters, digits, _ or - (start with a letter), up to 48');
const stateKey = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,31}$/, 'Names: letters, digits, _ (start with a letter)');
/** A number, a boolean, or a formula over the scene's values. */
export const formula = z.union([finite, z.boolean(), z.string().trim().min(1).max(400)]);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Colours are #rrggbb');
const text = (max: number) => z.string().max(max);
/**
 * What a behaviour, hotspot or edit acts on: a simulation entity id, `part:<partId>` (a whole
 * object of the scene) or `part:<partId>#<node name>` (a named piece inside a model).
 */
export const target = z
  .string()
  .regex(/^(?:[A-Za-z_][A-Za-z0-9_-]{0,47}|part:[A-Za-z0-9-]{1,64}(?:#.{1,200})?)$/, 'Target an entity id, part:<id> or part:<id>#<node>');

export const MATERIAL_PRESETS = [
  'plastic',
  'matte',
  'metal',
  'copper',
  'brass',
  'chrome',
  'glass',
  'water',
  'wood',
  'rubber',
  'skin',
  'glow',
  'ice',
  'rock',
] as const;
export const material = z.object({
  preset: z.enum(MATERIAL_PRESETS).optional(),
  color: hex.optional(),
  opacity: finite.min(0).max(1).optional(),
  emissive: hex.optional(),
  emissiveIntensity: finite.min(0).max(10).optional(),
  metalness: finite.min(0).max(1).optional(),
  roughness: finite.min(0).max(1).optional(),
  wireframe: z.boolean().optional(),
});

export const ENTITY_KINDS = [
  'box',
  'sphere',
  'cylinder',
  'cone',
  'torus',
  'capsule',
  'plane',
  'tube',
  'line',
  'lathe',
  'extrude',
  'arrow',
  'label',
  'liquid',
  'group',
  'prefab',
] as const;

export const entity = z.object({
  id: simId,
  kind: z.enum(ENTITY_KINDS),
  name: text(120).optional(),
  /** Another entity's id, `part:<id>` or `part:<id>#<node>`. Position is then relative to it. */
  parent: target.optional(),
  position: vec3.optional(),
  /** Degrees about X, Y, Z. */
  rotation: vec3.optional(),
  scale: z.union([vec3, finite.positive().max(1000)]).optional(),
  /** box / plane: [width, height, depth] (plane uses width × height, standing up; rotate to lay flat). */
  size: vec3.optional(),
  /** sphere, cylinder, cone, torus, capsule, tube thickness. */
  radius: finite.positive().max(500).optional(),
  /** cylinder: top radius when different from the bottom (a frustum). */
  radiusTop: finite.min(0).max(500).optional(),
  /** cylinder, cone, capsule, liquid. */
  height: finite.positive().max(500).optional(),
  /** torus: thickness of the ring. */
  thickness: finite.positive().max(100).optional(),
  /** tube / line: a path id. */
  path: simId.optional(),
  /** lathe: profile [radius, y] points spun around Y. extrude: outline [x, y] points. */
  points: z.array(vec2).min(2).max(200).optional(),
  /** extrude: thickness along Z. */
  depth: finite.positive().max(100).optional(),
  /** label: text, may hold {formula} or {formula:1} placeholders. */
  text: text(300).optional(),
  /** arrow: direction it points (need not be unit length). */
  direction: vec3.optional(),
  /** arrow: length, may be a formula (an arrow that grows with a force). */
  length: formula.optional(),
  /** liquid: 'box' or 'cylinder' container shape. */
  shape: z.enum(['box', 'cylinder']).optional(),
  /** liquid: fill level 0..1, may be a formula. */
  level: formula.optional(),
  /** liquid: gentle surface waves. */
  waves: z.boolean().optional(),
  prefab: z.string().max(40).optional(),
  params: z.record(z.string().max(40), formula).optional(),
  material: material.optional(),
  /** Hidden unless this formula is true. */
  visibleWhen: formula.optional(),
  /** Hidden by the teacher in the editor's object list (overrides visibleWhen). */
  hidden: z.boolean().optional(),
  /** Short label pinned above it. */
  label: text(80).optional(),
});

export const path = z.object({
  id: simId,
  points: z.array(vec3).min(2).max(LIMITS.pathPoints),
  closed: z.boolean().optional(),
  /** Curve smoothly through the points instead of straight segments with corners. */
  smooth: z.boolean().optional(),
});

const common = {
  id: simId,
  /** Only runs while this formula is true. */
  when: formula.optional(),
};
export const PARTICLES = ['dot', 'droplet', 'cell', 'bubble', 'spark', 'arrow', 'dash', 'electron'] as const;
const axis = z.enum(['x', 'y', 'z']);

export const behaviour = z.discriminatedUnion('type', [
  /** Particles moving along a path: electric current, water, blood, air, heat. */
  z.object({
    ...common,
    type: z.literal('flow'),
    path: simId,
    particle: z.enum(PARTICLES).default('dot'),
    color: hex.default('#5cc8ff'),
    size: finite.positive().max(5).default(0.35),
    /** Distance between particles. */
    spacing: finite.positive().max(20).default(0.35),
    /** Units per second; negative runs backwards. May be a formula. */
    speed: formula.default(1),
    /** 0..1, may be a formula (fade when nothing flows). */
    opacity: formula.optional(),
  }),
  /** A particle source: smoke, steam, bubbles, sparks, rain, snow, dust, gas, fire, stream. */
  z.object({
    ...common,
    type: z.literal('emitter'),
    kind: z.enum(['smoke', 'steam', 'bubbles', 'sparks', 'rain', 'snow', 'dust', 'gas', 'fire', 'stream']),
    /** Where particles start: a target (they follow it) or a point. */
    at: target.optional(),
    position: vec3.optional(),
    /** Box the particles start in, around `at`/`position`. */
    area: vec3.optional(),
    /** Main direction of travel. */
    direction: vec3.optional(),
    /** Particles per second, may be a formula (0 stops it). */
    rate: formula.default(30),
    speed: finite.min(0).max(50).default(1),
    /** Seconds each particle lives. */
    life: finite.positive().max(20).default(2),
    spread: finite.min(0).max(3).default(0.3),
    size: finite.positive().max(5).default(0.25),
    color: hex.optional(),
  }),
  z.object({
    ...common,
    type: z.literal('spin'),
    target,
    axis: axis.default('y'),
    /** Turns per second, may be a formula. */
    speed: formula.default(0.25),
  }),
  /** Back-and-forth: a pendulum (rotation), a piston (position), a heartbeat (scale). */
  z.object({
    ...common,
    type: z.literal('oscillate'),
    target,
    property: z.enum(['position', 'rotation', 'scale']).default('position'),
    axis: axis.default('y'),
    /** Units, degrees for rotation, or a fraction for scale. May be a formula. */
    amplitude: formula.default(0.5),
    /** Cycles per second, may be a formula. */
    frequency: formula.default(0.5),
    phase: finite.optional(),
  }),
  z.object({
    ...common,
    type: z.literal('orbit'),
    target,
    center: vec3.default([0, 0, 0]),
    radius: finite.positive().max(1000).default(3),
    /** Turns per second, may be a formula. */
    speed: formula.default(0.1),
    /** Tilt of the orbit plane in degrees. */
    tilt: finite.min(-90).max(90).optional(),
  }),
  z.object({
    ...common,
    type: z.literal('followPath'),
    target,
    path: simId,
    /** Units per second, may be a formula. */
    speed: formula.default(1),
    /** Turn to face along the path. */
    align: z.boolean().default(true),
  }),
  /** Sets one transform value from a formula: a lever angle, a piston position, a needle. */
  z.object({
    ...common,
    type: z.literal('bind'),
    target,
    property: z.enum(['position', 'rotation', 'scale']),
    axis: z.enum(['x', 'y', 'z', 'all']).default('y'),
    /** Added to the object's own value (rotation in degrees). For scale, multiplies. */
    value: formula,
    /** Seconds to ease towards a new value (0 = instant). */
    smooth: finite.min(0).max(5).default(0.15),
  }),
  z.object({
    ...common,
    type: z.literal('glow'),
    target,
    color: hex.default('#ffb347'),
    /** 0..3, may be a formula. */
    intensity: formula.default(1),
    /** Also light up its surroundings. */
    light: z.boolean().default(false),
  }),
  z.object({
    ...common,
    type: z.literal('pulse'),
    target,
    /** Extra size at the peak, 0.1 = 10%. */
    amount: formula.default(0.1),
    /** Beats per second, may be a formula. */
    frequency: formula.default(1),
  }),
  /** Colour from a value: hot/cold metal, pH indicator, pressure. */
  z.object({
    ...common,
    type: z.literal('colorBy'),
    target,
    value: formula,
    min: finite.default(0),
    max: finite.default(1),
    from: hex.default('#3b82f6'),
    to: hex.default('#ef4444'),
  }),
  z.object({
    ...common,
    type: z.literal('opacity'),
    target,
    /** 0..1, may be a formula. */
    value: formula,
  }),
  z.object({
    ...common,
    type: z.literal('show'),
    target,
    /** Visible while true. */
    value: formula,
  }),
  /** Pulls a model's pieces apart from its centre, `amount` 0..2 (may be a formula). */
  z.object({
    ...common,
    type: z.literal('explode'),
    target,
    amount: formula.default(0.5),
  }),
  /** Steps through values over time. */
  z.object({
    ...common,
    type: z.literal('keyframes'),
    target,
    property: z.enum(['position', 'rotation', 'scale']),
    axis: z.enum(['x', 'y', 'z', 'all']).default('y'),
    keys: z.array(z.object({ t: finite.min(0).max(600), v: finite })).min(2).max(60),
    loop: z.boolean().default(true),
  }),
]);

export const control = z.object({
  id: simId,
  type: z.enum(['toggle', 'slider', 'stepper', 'select', 'button']),
  label: text(80),
  /** The state value it changes (not for buttons). */
  state: stateKey.optional(),
  min: finite.optional(),
  max: finite.optional(),
  step: finite.positive().optional(),
  unit: text(12).optional(),
  options: z.array(z.object({ label: text(60), value: finite })).max(12).optional(),
  /** button: values to set, each a formula (`{"bulbs": "bulbs + 1"}`). */
  set: z.record(stateKey, formula).optional(),
});

export const interaction = z.object({
  id: simId,
  /** Clicking this changes state. */
  target,
  set: z.record(stateKey, formula),
  hint: text(80).optional(),
});

export const hotspot = z.object({
  id: simId,
  target,
  title: text(120),
  note: text(1200),
  ask: text(400).optional(),
  /** Pin offset from the target's centre. */
  offset: vec3.optional(),
});

export const readout = z.object({
  label: text(40),
  value: formula,
  unit: text(12).optional(),
  digits: z.number().int().min(0).max(4).optional(),
});

export const caption = z.object({
  /** Shown while true; the first matching caption wins. */
  when: formula.optional(),
  text: text(400),
});

/** A change to an existing model (or one of its named pieces) that is always applied. */
export const modelEdit = z.object({
  id: simId,
  target,
  color: hex.optional(),
  opacity: finite.min(0).max(1).optional(),
  visible: z.boolean().optional(),
  /** Glow outline-like emphasis. */
  highlight: z.boolean().optional(),
  /** Moves the piece by this much (model-local units). */
  offset: vec3.optional(),
  scale: z.union([vec3, finite.positive().max(100)]).optional(),
  label: text(80).optional(),
});

export const provenance = z.object({
  service: z.literal('scene.author'),
  contractVersion: z.string().max(20),
  promptSetVersion: z.string().max(20),
  formatVersion: z.number().int(),
  at: z.string().max(40),
});

export const simLayer = z.object({
  version: z.literal(SIM_FORMAT_VERSION),
  entities: z.array(entity).max(LIMITS.entities).default([]),
  paths: z.array(path).max(LIMITS.paths).default([]),
  state: z.record(stateKey, z.union([finite, z.boolean()])).default({}),
  derived: z.record(stateKey, formula).default({}),
  behaviours: z.array(behaviour).max(LIMITS.behaviours).default([]),
  controls: z.array(control).max(LIMITS.controls).default([]),
  interactions: z.array(interaction).max(40).default([]),
  hotspots: z.array(hotspot).max(LIMITS.hotspots).default([]),
  readouts: z.array(readout).max(8).default([]),
  captions: z.array(caption).max(12).default([]),
  modelEdits: z.array(modelEdit).max(LIMITS.modelEdits).default([]),
  /** Where the most recent AI edit came from. */
  provenance: provenance.optional(),
});

export type SimLayer = z.infer<typeof simLayer>;
export type SimEntity = z.infer<typeof entity>;
export type SimPath = z.infer<typeof path>;
export type SimBehaviour = z.infer<typeof behaviour>;
export type SimControl = z.infer<typeof control>;
export type SimHotspot = z.infer<typeof hotspot>;
export type SimInteraction = z.infer<typeof interaction>;
export type SimModelEdit = z.infer<typeof modelEdit>;
export type SimMaterial = z.infer<typeof material>;
export type Formula = z.infer<typeof formula>;

export const emptySim = (): SimLayer => simLayer.parse({ version: SIM_FORMAT_VERSION });
