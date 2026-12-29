'use client';
/**
 * The simulation's controls, readings, caption and open note, for the floating VR/AR panel. Mirrors
 * `SimPanel`, using buttons only: sliders become − / +, selects step through their options.
 */
import { asNumber, fillTemplate, type SimLayer } from '@lessoncloud/types/scene';
import type { SimStore } from '../../lib/sim/runtime';
import type { PanelBuilder } from './xr-panel';

const round = (v: number, digits = 2) => String(Math.round(v * 10 ** digits) / 10 ** digits);

export function buildSimPanel(b: PanelBuilder, sim: SimLayer, store: SimStore) {
  for (const c of sim.controls) {
    const raw = c.state !== undefined ? store.state[c.state] : undefined;
    const value = typeof raw === 'number' ? raw : raw ? 1 : 0;
    const unit = c.unit ? ` ${c.unit}` : '';
    const set = (v: number | boolean) => c.state && store.set(c.state, v);
    switch (c.type) {
      case 'toggle':
        b.buttons([{ label: `${c.label}: ${raw ? 'On' : 'Off'}`, active: !!raw, act: () => set(!raw), wide: true }]);
        break;
      case 'slider':
      case 'stepper': {
        const min = c.min ?? (c.type === 'slider' ? 0 : -Infinity),
          max = c.max ?? (c.type === 'slider' ? 1 : Infinity);
        // A slider moves a tenth of its range per press, rounded to its own step.
        const step =
          c.type === 'stepper'
            ? (c.step ?? 1)
            : Math.max(c.step ?? 0, Number.isFinite(max - min) ? (max - min) / 10 : 1);
        b.stepper(
          c.label,
          round(value) + unit,
          value > min ? () => set(Math.max(min, value - step)) : null,
          value < max ? () => set(Math.min(max, value + step)) : null,
        );
        break;
      }
      case 'select': {
        const options = c.options ?? [];
        const at = Math.max(0, options.findIndex((o) => o.value === value));
        b.stepper(
          c.label,
          options[at]?.label ?? String(value),
          options.length > 1 ? () => set(options[(at - 1 + options.length) % options.length]!.value) : null,
          options.length > 1 ? () => set(options[(at + 1) % options.length]!.value) : null,
        );
        break;
      }
      case 'button':
        b.buttons([{ label: c.label, act: () => c.set && store.apply(c.set), wide: true }]);
        break;
    }
  }
  if (sim.readouts.length) {
    b.divider();
    for (const r of sim.readouts)
      b.readout(r.label, round(asNumber(store.value(r.value, 0)), r.digits ?? 2) + (r.unit ? ` ${r.unit}` : ''));
  }
  if (sim.behaviours.length)
    b.buttons([
      { label: store.playing ? 'Pause' : 'Play', act: () => store.setPlaying(!store.playing) },
      { label: 'Reset', act: () => store.load(sim) },
    ]);
  const caption = sim.captions.find((c) => c.when === undefined || store.bool(c.when, false));
  if (caption) b.text(fillTemplate(caption.text, store.scope()), { size: 22, color: '#3b2f9e', bold: true, lines: 4 });
  const note = sim.hotspots.find((h) => h.id === store.openHotspot);
  if (note) {
    b.divider();
    b.title(`${sim.hotspots.indexOf(note) + 1}. ${note.title}`);
    b.text(note.note, { lines: 8 });
    if (note.ask) b.text(`Ask the class: ${note.ask}`, { color: '#3b2f9e', bold: true, lines: 4 });
    b.buttons([{ label: 'Close note', act: () => store.open(null) }]);
  }
}
