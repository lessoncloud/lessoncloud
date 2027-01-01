'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, Pause, Play, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { asNumber, fillTemplate, type SimLayer } from '@lessoncloud/types/scene';
import type { SimStore } from '../../lib/sim/runtime';
import { SMALL_SCREEN } from '../../lib/small-screen';
import { ListenButton } from '../listen-button';
import css from './sim.module.css';

/**
 * The learner's side of a simulation: one control panel on the left, the same in Scene Builder,
 * the preview and the student view, holding its controls, live readings and the caption that
 * explains what is happening. It folds away to a small button. The open hotspot note sits on the
 * right. Drawn over the 3D view.
 */
export function SimPanel({
  sim,
  store,
  className,
}: {
  sim: SimLayer;
  store: SimStore;
  className?: string;
}) {
  // On a phone the controls would cover the simulation and its steps, so they open on request.
  const [folded, setFolded] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(SMALL_SCREEN).matches,
  );
  useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  // Readings and captions can depend on time, so refresh a few times a second.
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, []);
  const scope = store.scope();
  const caption = sim.captions.find((c) => c.when === undefined || store.bool(c.when, false));
  const note = sim.hotspots.find((h) => h.id === store.openHotspot);
  const noteNumber = note ? sim.hotspots.indexOf(note) + 1 : 0;
  const animated = sim.behaviours.length > 0;
  const hasPanel =
    sim.controls.length > 0 || sim.readouts.length > 0 || animated || sim.captions.length > 0;
  return (
    <>
      {hasPanel && folded && (
        <button
          type="button"
          className={`${css.unfold} ${className ?? ''}`}
          onClick={() => setFolded(false)}
          aria-label="Show simulation controls"
        >
          <SlidersHorizontal size={16} aria-hidden /> Controls
        </button>
      )}
      {hasPanel && !folded && (
        <div className={`${css.panel} ${className ?? ''}`} role="group" aria-label="Simulation controls">
          <div className={css.panelHead}>
            <span>
              <SlidersHorizontal size={15} aria-hidden /> Simulation
            </span>
            <button
              type="button"
              className={css.fold}
              onClick={() => setFolded(true)}
              aria-label="Hide simulation controls"
              title="Hide controls"
            >
              <ChevronLeft size={16} aria-hidden />
            </button>
          </div>
          {sim.controls.map((c) => {
            const raw = c.state !== undefined ? store.state[c.state] : undefined;
            const value = typeof raw === 'number' ? raw : raw ? 1 : 0;
            switch (c.type) {
              case 'toggle':
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="switch"
                    aria-checked={!!raw}
                    className={css.toggle}
                    onClick={() => c.state && store.set(c.state, !raw)}
                  >
                    <span className={css.toggleLabel}>{c.label}</span>
                    <span className={css.toggleState}>{raw ? 'On' : 'Off'}</span>
                    <span className={css.switch} aria-hidden>
                      <span />
                    </span>
                  </button>
                );
              case 'slider':
                return (
                  <label key={c.id} className={css.slider}>
                    <span>
                      {c.label}
                      <b>
                        {round(value)}
                        {c.unit ? ` ${c.unit}` : ''}
                      </b>
                    </span>
                    <input
                      type="range"
                      min={c.min ?? 0}
                      max={c.max ?? 1}
                      step={c.step ?? ((c.max ?? 1) - (c.min ?? 0)) / 100}
                      value={value}
                      onChange={(e) => c.state && store.set(c.state, e.target.valueAsNumber)}
                    />
                  </label>
                );
              case 'stepper': {
                const step = c.step ?? 1;
                return (
                  <div key={c.id} className={css.stepper}>
                    <span>{c.label}</span>
                    <button type="button" aria-label={`Fewer: ${c.label}`} disabled={value <= (c.min ?? -Infinity)} onClick={() => c.state && store.set(c.state, Math.max(c.min ?? -Infinity, value - step))}>
                      −
                    </button>
                    <b>
                      {round(value)}
                      {c.unit ? ` ${c.unit}` : ''}
                    </b>
                    <button type="button" aria-label={`More: ${c.label}`} disabled={value >= (c.max ?? Infinity)} onClick={() => c.state && store.set(c.state, Math.min(c.max ?? Infinity, value + step))}>
                      +
                    </button>
                  </div>
                );
              }
              case 'select':
                return (
                  <label key={c.id} className={css.slider}>
                    <span>{c.label}</span>
                    <select value={value} onChange={(e) => c.state && store.set(c.state, Number(e.target.value))}>
                      {(c.options ?? []).map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              case 'button':
                return (
                  <button key={c.id} type="button" className={css.action} onClick={() => c.set && store.apply(c.set)}>
                    {c.label}
                  </button>
                );
            }
          })}
          {sim.readouts.length > 0 && (
            <div className={css.readouts}>
              {sim.readouts.map((r, i) => (
                <div key={i}>
                  <span>{r.label}</span>
                  <b>
                    {round(asNumber(store.value(r.value, 0)), r.digits ?? 2)}
                    {r.unit ? ` ${r.unit}` : ''}
                  </b>
                </div>
              ))}
            </div>
          )}
          {animated && (
            <div className={css.transport}>
              <button type="button" onClick={() => store.setPlaying(!store.playing)}>
                {store.playing ? <Pause size={15} /> : <Play size={15} />}
                {store.playing ? 'Pause' : 'Play'}
              </button>
              <button type="button" onClick={() => store.load(sim)} title="Back to the starting values">
                <RotateCcw size={15} /> Reset
              </button>
            </div>
          )}
          {caption && (
            <p className={css.dockedCaption} aria-live="polite">
              {fillTemplate(caption.text, scope)}
            </p>
          )}
        </div>
      )}
      {note && (
        <div className={css.note} role="dialog" aria-label={note.title}>
          <button type="button" className={css.close} aria-label="Close note" onClick={() => store.open(null)}>
            <X size={16} />
          </button>
          <h3>
            {noteNumber}. {note.title}
          </h3>
          <p>{note.note}</p>
          {note.ask && <p className={css.ask}>Ask the class: {note.ask}</p>}
          <ListenButton label text={`${note.title}. ${note.note} ${note.ask ?? ''}`} />
        </div>
      )}
    </>
  );
}

function round(v: number, digits = 2) {
  return String(Math.round(v * 10 ** digits) / 10 ** digits);
}
