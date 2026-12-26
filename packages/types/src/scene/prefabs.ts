/**
 * Ready-made components the AI (and teachers) can place in a simulation scene. This file holds only
 * what each one is and which settings it takes; the browser draws them
 * (apps/web/components/sim/prefabs.tsx). Settings marked `formula` may be a number or a formula
 * over the scene's values, worked out every frame (a bulb's `brightness: "I / 1"`).
 */

export type PrefabParam = {
  type: 'number' | 'boolean' | 'color' | 'text';
  default: number | boolean | string;
  /** May be a formula over the scene's values. */
  formula?: boolean;
  about: string;
};
export type PrefabSpec = {
  about: string;
  /** Rough size in scene units at scale 1, so the AI can place it sensibly. */
  size: [number, number, number];
  params: Record<string, PrefabParam>;
};

const color = (value: string, about = 'Main colour'): PrefabParam => ({ type: 'color', default: value, about });

export const PREFABS = {
  // Electricity
  battery: {
    about: 'A cell/battery lying along X: + terminal at +X end, − at −X end. Shows its voltage.',
    size: [1.6, 0.7, 0.7],
    params: {
      volts: { type: 'number', default: 6, formula: true, about: 'Voltage shown on the label' },
      showLabel: { type: 'boolean', default: true, about: 'Show the voltage label' },
    },
  },
  bulb: {
    about: 'A light bulb on a holder, glass globe on top. Terminals at the base (±0.3 X).',
    size: [0.8, 1.5, 0.8],
    params: {
      brightness: { type: 'number', default: 0, formula: true, about: '0 = off, 1 = normal, up to 1.5 = very bright' },
      color: color('#ffc46b', 'Glow colour'),
    },
  },
  switch: {
    about: 'A knife switch along X with a hinged lever; terminals at ±0.5 X. Clickable.',
    size: [1.1, 0.5, 0.55],
    params: { closed: { type: 'boolean', default: true, formula: true, about: 'Lever down (closed) or up (open)' } },
  },
  resistor: {
    about: 'A resistor along X with colour bands; leads at ±0.6 X.',
    size: [1.2, 0.3, 0.3],
    params: { glow: { type: 'number', default: 0, formula: true, about: 'Heat glow 0..1' } },
  },
  meter: {
    about: 'An ammeter/voltmeter dial; needle follows `value` between min and max.',
    size: [0.9, 0.9, 0.3],
    params: {
      value: { type: 'number', default: 0, formula: true, about: 'Reading' },
      min: { type: 'number', default: 0, about: 'Dial minimum' },
      max: { type: 'number', default: 2, about: 'Dial maximum' },
      symbol: { type: 'text', default: 'A', about: 'Letter on the dial: A or V' },
    },
  },
  led: {
    about: 'A small LED; legs at ±0.1 X.',
    size: [0.3, 0.6, 0.3],
    params: {
      brightness: { type: 'number', default: 0, formula: true, about: '0..1' },
      color: color('#ff3b3b', 'LED colour'),
    },
  },
  motor: {
    about: 'A small DC motor with a shaft along +X that spins at `speed` turns per second.',
    size: [0.9, 0.7, 0.7],
    params: { speed: { type: 'number', default: 0, formula: true, about: 'Turns per second' } },
  },
  // Fluids and lab
  tank: {
    about: 'An open glass tank (box) with liquid filled from the bottom.',
    size: [2, 1.5, 1.2],
    params: {
      width: { type: 'number', default: 2, about: 'Size along X' },
      height: { type: 'number', default: 1.5, about: 'Size along Y' },
      depth: { type: 'number', default: 1.2, about: 'Size along Z' },
      level: { type: 'number', default: 0.6, formula: true, about: 'Liquid level 0..1' },
      liquid: color('#3ba7ff', 'Liquid colour'),
    },
  },
  beaker: {
    about: 'A glass beaker with liquid.',
    size: [0.8, 1, 0.8],
    params: {
      level: { type: 'number', default: 0.5, formula: true, about: 'Liquid level 0..1' },
      liquid: color('#3ba7ff', 'Liquid colour'),
    },
  },
  flask: {
    about: 'A conical (Erlenmeyer) flask with liquid.',
    size: [0.9, 1.2, 0.9],
    params: {
      level: { type: 'number', default: 0.35, formula: true, about: 'Liquid level 0..1' },
      liquid: color('#7ad16b', 'Liquid colour'),
    },
  },
  testTube: {
    about: 'A test tube standing up, with liquid.',
    size: [0.25, 1.2, 0.25],
    params: {
      level: { type: 'number', default: 0.4, formula: true, about: 'Liquid level 0..1' },
      liquid: color('#e85b9a', 'Liquid colour'),
    },
  },
  burner: {
    about: 'A Bunsen burner with a flame whose size follows `flame` (0 = off).',
    size: [0.5, 1.1, 0.5],
    params: { flame: { type: 'number', default: 1, formula: true, about: 'Flame size 0..1.5' } },
  },
  tap: {
    about: 'A tap/faucet; water leaves the spout at local (0.45, -0.1, 0) when open.',
    size: [0.7, 0.6, 0.3],
    params: { open: { type: 'number', default: 1, formula: true, about: 'How open 0..1 (handle turns)' } },
  },
  pump: {
    about: 'A water pump body with a spinning impeller; inlet at −X, outlet on top.',
    size: [0.9, 0.8, 0.7],
    params: { speed: { type: 'number', default: 1, formula: true, about: 'Turns per second' } },
  },
  // Mechanics
  gear: {
    about: 'A spur gear in the XY plane (axle along Z). Spins at `speed` turns per second.',
    size: [1, 1, 0.25],
    params: {
      teeth: { type: 'number', default: 16, about: 'Number of teeth (6–60)' },
      radius: { type: 'number', default: 0.5, about: 'Pitch radius' },
      speed: { type: 'number', default: 0, formula: true, about: 'Turns per second (negative = reverse)' },
      color: color('#9aa6b2'),
    },
  },
  pulley: {
    about: 'A pulley wheel in the XY plane (axle along Z).',
    size: [0.8, 0.8, 0.2],
    params: {
      radius: { type: 'number', default: 0.4, about: 'Wheel radius' },
      speed: { type: 'number', default: 0, formula: true, about: 'Turns per second' },
    },
  },
  spring: {
    about: 'A coil spring along Y from 0 up to `length`.',
    size: [0.4, 1, 0.4],
    params: {
      length: { type: 'number', default: 1, formula: true, about: 'Current length' },
      coils: { type: 'number', default: 10, about: 'Number of coils' },
      color: color('#b9c2c6'),
    },
  },
  weight: {
    about: 'A slotted mass/weight with a hook, labelled with its mass.',
    size: [0.5, 0.6, 0.5],
    params: { label: { type: 'text', default: '1 kg', about: 'Text on the weight' } },
  },
  // Earth and space
  planet: {
    about: 'A planet sphere with optional rings.',
    size: [1, 1, 1],
    params: {
      radius: { type: 'number', default: 0.5, about: 'Radius' },
      color: color('#4b8bd6'),
      rings: { type: 'boolean', default: false, about: 'Saturn-like rings' },
    },
  },
  sun: {
    about: 'A glowing star that lights the scene around it.',
    size: [2, 2, 2],
    params: { radius: { type: 'number', default: 1, about: 'Radius' } },
  },
  cloud: {
    about: 'A puffy cloud.',
    size: [2, 0.9, 1.2],
    params: { color: color('#f4f7fb'), dark: { type: 'number', default: 0, formula: true, about: 'Rain-cloud darkness 0..1' } },
  },
  mountain: {
    about: 'A mountain/volcano cone with optional snow cap.',
    size: [3, 2, 3],
    params: { color: color('#6f7f5a'), snow: { type: 'boolean', default: true, about: 'Snow cap' } },
  },
  water: {
    about: 'A flat body of water (sea, lake) with gentle waves, size width × depth.',
    size: [6, 0.1, 4],
    params: {
      width: { type: 'number', default: 6, about: 'Size along X' },
      depth: { type: 'number', default: 4, about: 'Size along Z' },
      color: color('#2f86d6'),
    },
  },
  tree: {
    about: 'A simple tree.',
    size: [1, 2, 1],
    params: { color: color('#3f9b4b', 'Leaf colour') },
  },
  // Biology
  cell: {
    about: 'A rounded cell with a nucleus.',
    size: [1.2, 0.8, 1.2],
    params: { color: color('#f2a7b8'), nucleus: color('#7a4fd0', 'Nucleus colour') },
  },
} as const satisfies Record<string, PrefabSpec>;

export type PrefabName = keyof typeof PREFABS;
export const PREFAB_NAMES = Object.keys(PREFABS) as PrefabName[];
