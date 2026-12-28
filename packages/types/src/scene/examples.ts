import type { SceneOp } from './ops';

/**
 * Worked examples, written as the AI writes changes. The circuit is the main example in the AI's
 * prompt and a starter in the Scene Builder; the tests check every example applies cleanly.
 */

const Y = -0.7; // wire height above the board

/** A series circuit: battery, switch, up to three bulbs, current flow, meters and notes. */
export const CIRCUIT_EXAMPLE: SceneOp[] = [
  { op: 'setScene', set: { title: 'Simple electric circuit', goal: 'Explain why bulbs in series glow dimmer and why an open switch stops the current everywhere.', sky: '#0f1716', ambient: 0.7, light: 1.6 } },
  { op: 'setState', values: { V: 6, closed: true, bulbs: 1, conventional: true } },
  {
    op: 'setDerived',
    values: { R: 'bulbs * 6', I: 'closed ? V / R : 0', P: 'I * I * 6', glow: 'sqrt(P / 6)' },
  },
  { op: 'add', kind: 'entity', item: { id: 'board', kind: 'box', name: 'Board', size: [9, 0.22, 6], position: [0, -0.89, 0], material: { preset: 'matte', color: '#e5e7eb' } } },
  {
    op: 'add',
    kind: 'path',
    item: { id: 'loop', points: [[-3, Y, -0.8], [-3, Y, -2], [3, Y, -2], [3, Y, 2], [-3, Y, 2], [-3, Y, 0.8]] },
  },
  { op: 'add', kind: 'entity', item: { id: 'wire', kind: 'tube', name: 'Copper wire', path: 'loop', radius: 0.05, material: { preset: 'copper' } } },
  { op: 'add', kind: 'entity', item: { id: 'bat1', kind: 'prefab', prefab: 'battery', name: 'Battery', position: [-3, -0.4, 0], rotation: [0, 90, 0], params: { volts: 'V' } } },
  { op: 'add', kind: 'entity', item: { id: 'sw1', kind: 'prefab', prefab: 'switch', name: 'Switch', position: [3, -0.78, 0], rotation: [0, 90, 0], params: { closed: 'closed' } } },
  { op: 'add', kind: 'entity', item: { id: 'bulb1', kind: 'prefab', prefab: 'bulb', name: 'Bulb 1', position: [-1, -0.78, -2], params: { brightness: 'glow' } } },
  { op: 'add', kind: 'entity', item: { id: 'bulb2', kind: 'prefab', prefab: 'bulb', name: 'Bulb 2', position: [1.4, -0.78, -2], params: { brightness: 'glow' }, visibleWhen: 'bulbs >= 2' } },
  { op: 'add', kind: 'entity', item: { id: 'bulb3', kind: 'prefab', prefab: 'bulb', name: 'Bulb 3', position: [0, -0.78, 2], params: { brightness: 'glow' }, visibleWhen: 'bulbs >= 3' } },
  {
    op: 'add',
    kind: 'behaviour',
    item: { id: 'current', type: 'flow', path: 'loop', particle: 'dot', color: '#5cc8ff', spacing: 0.32, speed: 'I * 1.3 * (conventional ? 1 : -1)', opacity: 'closed ? 1 : 0.25' },
  },
  { op: 'add', kind: 'interaction', item: { id: 'clickSwitch', target: 'sw1', set: { closed: '!closed' }, hint: 'Click the switch' } },
  { op: 'add', kind: 'control', item: { id: 'cSwitch', type: 'toggle', label: 'Switch closed', state: 'closed' } },
  { op: 'add', kind: 'control', item: { id: 'cBulbs', type: 'stepper', label: 'Bulbs in series', state: 'bulbs', min: 1, max: 3, step: 1 } },
  { op: 'add', kind: 'control', item: { id: 'cVolts', type: 'slider', label: 'Battery voltage', state: 'V', min: 1.5, max: 9, step: 1.5, unit: 'V' } },
  { op: 'add', kind: 'control', item: { id: 'cFlow', type: 'toggle', label: 'Conventional current (off = electron flow)', state: 'conventional' } },
  {
    op: 'setReadouts',
    readouts: [
      { label: 'Voltage', value: 'V', unit: 'V', digits: 1 },
      { label: 'Resistance', value: 'R', unit: 'Ω', digits: 0 },
      { label: 'Current', value: 'I', unit: 'A', digits: 2 },
      { label: 'Power per bulb', value: 'P', unit: 'W', digits: 2 },
    ],
  },
  {
    op: 'setCaptions',
    captions: [
      { when: '!closed', text: 'The switch is open, so there is a gap in the loop. No current flows anywhere and every bulb goes dark.' },
      { when: 'bulbs == 1', text: '{V:1} V pushes {I} A through one bulb. All of the battery’s push is used by that bulb.' },
      { text: '{bulbs:0} bulbs in series: the resistance adds up to {R:0} Ω, so only {I} A flows. Each bulb gets less of the push and glows dimmer.' },
    ],
  },
  {
    op: 'add',
    kind: 'hotspot',
    item: { id: 'hBattery', target: 'bat1', title: 'The battery pushes', note: 'A chemical reaction inside the cell pushes charge out of the + end, round the circuit and back into the − end. More volts means a stronger push, so more current flows.', ask: 'If we double the voltage, what do you predict happens to the current?', offset: [0, 0.7, 0] },
  },
  {
    op: 'add',
    kind: 'hotspot',
    item: { id: 'hBulb', target: 'bulb1', title: 'Why the filament glows', note: 'The thin coiled wire resists the current. The energy heats it to about 2,500 °C, hot enough to glow white. Add a second bulb in series and each gets less of the push, so both glow dimmer.', ask: 'Two bulbs in series: where does the missing brightness go?', offset: [0, 1.8, 0] },
  },
  {
    op: 'add',
    kind: 'hotspot',
    item: { id: 'hSwitch', target: 'sw1', title: 'An open switch is a gap', note: 'Charge cannot jump the air gap, so the current stops everywhere in the loop at the same moment, not just after the switch.', ask: 'Why does the bulb go out even though it is before the switch?', offset: [0, 0.8, 0] },
  },
  { op: 'addShot', title: 'The whole circuit', note: 'Follow the glowing dots from the + end of the battery, through the bulb and switch, back to the − end.', position: [0.5, 6, 8.3], target: [0.3, -0.6, 0.25] },
];

/**
 * Something that swings: everything hangs from a group at the pivot, and only the group turns.
 * It uses formulas for a size and positions, so `lowerFormulas` must run before it is applied.
 */
export const PENDULUM_EXAMPLE: SceneOp[] = [
  { op: 'setScene', set: { title: 'Simple pendulum', goal: 'Find out what sets the time of one swing.', sky: '#edf1fb', ground: true } },
  { op: 'setState', values: { L: 1.5, A: 20 } },
  { op: 'setDerived', values: { T: '2 * pi * sqrt(L / 9.8)', angle: 'A * cos(2 * pi * t / T)' } },
  { op: 'add', kind: 'entity', item: { id: 'stand', kind: 'box', name: 'Stand', size: [0.2, 4, 0.2], position: [-1.6, 1, -0.4], material: { preset: 'matte', color: '#e5e7eb' } } },
  { op: 'add', kind: 'entity', item: { id: 'beam', kind: 'box', name: 'Beam', size: [2, 0.15, 0.2], position: [-0.7, 3, -0.4], material: { preset: 'matte', color: '#e5e7eb' } } },
  { op: 'add', kind: 'entity', item: { id: 'swing', kind: 'group', name: 'Pivot', position: [0, 3, 0] } },
  { op: 'add', kind: 'entity', item: { id: 'string', kind: 'cylinder', name: 'String', parent: 'swing', radius: 0.03, height: 'L', position: [0, '-L / 2', 0], material: { color: '#212121' } } },
  { op: 'add', kind: 'entity', item: { id: 'bob', kind: 'sphere', name: 'Bob', parent: 'swing', radius: 0.25, position: [0, '-L', 0], material: { preset: 'metal', color: '#1e88e5' } } },
  { op: 'add', kind: 'behaviour', item: { id: 'swinging', type: 'bind', target: 'swing', property: 'rotation', axis: 'z', value: 'angle', smooth: 0 } },
  { op: 'add', kind: 'control', item: { id: 'cL', type: 'slider', label: 'String length', state: 'L', min: 0.5, max: 3, step: 0.1, unit: 'm' } },
  { op: 'add', kind: 'control', item: { id: 'cA', type: 'slider', label: 'Starting angle', state: 'A', min: 5, max: 30, step: 1, unit: '°' } },
  { op: 'setReadouts', readouts: [{ label: 'Time of one swing', value: 'T', unit: 's', digits: 2 }] },
  { op: 'setCaptions', captions: [{ text: 'A {L:1} m string takes {T:2} s for one full swing. Make it longer and the swing slows down.' }] },
  { op: 'add', kind: 'hotspot', item: { id: 'hBob', target: 'bob', title: 'Weight at the end', note: 'Gravity pulls the bob back towards the middle. A heavier bob is pulled harder but is also harder to move, so its mass does not change the time of a swing.', ask: 'What would happen on the Moon, where gravity is weaker?' } },
  { op: 'addShot', title: 'The pendulum', note: 'Count ten swings, then change the length and count again.', position: [2.5, 2.4, 7.5], target: [-0.4, 1.3, 0] },
];

/** A short second example: water from a tap filling a tank, with a valve slider. */
export const WATER_EXAMPLE: SceneOp[] = [
  { op: 'setState', values: { open: 0.6 } },
  { op: 'setDerived', values: { level: 'clamp(0.15 + wave(t * open, 12) * 0.8, 0, 0.95)' } },
  { op: 'add', kind: 'entity', item: { id: 'tank', kind: 'prefab', prefab: 'tank', position: [0, -1, 0], params: { level: 'level' } } },
  { op: 'add', kind: 'entity', item: { id: 'tap1', kind: 'prefab', prefab: 'tap', position: [-0.4, 1.2, 0], params: { open: 'open' } } },
  { op: 'add', kind: 'behaviour', item: { id: 'pour', type: 'emitter', kind: 'stream', position: [0.05, 1.1, 0], direction: [0, -1, 0], rate: 'open * 120', speed: 3, life: 0.36, spread: 0.03, size: 0.12, color: '#58b4ff' } },
  { op: 'add', kind: 'control', item: { id: 'cTap', type: 'slider', label: 'Tap opening', state: 'open', min: 0, max: 1, step: 0.1 } },
];
