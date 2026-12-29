'use client';
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { clampWidth, PANEL_SIZES, panels, usePanels, type PanelName } from '../lib/editor-panels';

/**
 * The line between a panel and the page: drag it, use the arrow keys, or double-click for the
 * first width. Dragging far past the smallest width closes the panel.
 */
export function PanelHandle({ panel, label, after = false }: {
  panel: PanelName;
  label: string;
  /** The panel is on the right of the handle. */
  after?: boolean;
}) {
  const { width } = usePanels();
  const [min, max, start] = PANEL_SIZES[panel];
  const drag = useRef<{ x: number; width: number; raw: number } | null>(null);
  const direction = after ? -1 : 1;
  // The page is redrawn once, on release; until then only the width itself changes.
  const show = (el: HTMLElement, px: number) =>
    el.closest<HTMLElement>('.lesson-playground')?.style.setProperty(`--panel-${panel}`, `${px}px`);

  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, width: width[panel], raw: width[panel] };
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    drag.current.raw = drag.current.width + (event.clientX - drag.current.x) * direction;
    show(event.currentTarget, clampWidth(panel, drag.current.raw));
  }
  function end(event: PointerEvent<HTMLDivElement>, keep: boolean) {
    const done = drag.current;
    if (!done) return;
    drag.current = null;
    if (keep && done.raw >= min * 0.6) return panels.resize(panel, done.raw);
    show(event.currentTarget, done.width);
    if (keep) panels.show(panel, false);
  }
  function key(event: KeyboardEvent) {
    const step = event.shiftKey ? 40 : 12;
    const next = {
      ArrowLeft: width[panel] - step * direction,
      ArrowRight: width[panel] + step * direction,
      Home: min,
      End: max,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    panels.resize(panel, next);
  }
  return (
    <div
      role="separator" tabIndex={0} aria-orientation="vertical" aria-label={`Resize ${label}`}
      aria-valuenow={width[panel]} aria-valuemin={min} aria-valuemax={max}
      title="Drag to resize. Double-click to reset." className="panel-handle"
      onPointerDown={down} onPointerMove={move} onPointerUp={(e) => end(e, true)} onPointerCancel={(e) => end(e, false)}
      onDoubleClick={() => panels.resize(panel, start)} onKeyDown={key}
    />
  );
}
