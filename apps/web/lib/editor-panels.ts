import { useSyncExternalStore } from 'react';

/**
 * The lesson editor's panels: which are open and how wide they are. One store for the whole
 * editor, kept in this browser, so a teacher's arrangement is there next time.
 */
export type PanelName = 'outline' | 'slides' | 'inspector' | 'assistant';

/** Narrowest, widest and first width of each panel, in pixels. */
export const PANEL_SIZES: Record<PanelName, readonly [min: number, max: number, start: number]> = {
  outline: [160, 360, 210],
  slides: [112, 280, 150],
  inspector: [220, 440, 290],
  assistant: [260, 520, 320],
};
type Open = Record<PanelName, boolean>;
export interface PanelState {
  width: Record<PanelName, number>;
  open: Open;
  /** What was open before Focus, so leaving it brings the panels back. */
  before: Open | null;
}

const KEY = 'lc-editor-panels';
const names = Object.keys(PANEL_SIZES) as PanelName[];
const every = <T>(value: (name: PanelName) => T) =>
  Object.fromEntries(names.map((name) => [name, value(name)])) as Record<PanelName, T>;

export const clampWidth = (name: PanelName, width: number) => {
  const [min, max] = PANEL_SIZES[name];
  return Math.round(Math.min(max, Math.max(min, width)));
};

/** The first arrangement leaves the slide most of the screen. */
export const startState = (screen: number): PanelState => ({
  width: every((name) => PANEL_SIZES[name][2]),
  open: { outline: screen >= 1100, slides: true, inspector: false, assistant: screen >= 1600 },
  before: null,
});

/** Reads a saved arrangement; anything missing or damaged falls back to the first one. */
export function readPanels(saved: string | null, screen: number): PanelState {
  const start = startState(screen);
  try {
    const value = JSON.parse(saved ?? 'null') as Partial<PanelState> | null;
    const open = (from: Partial<Open> | null | undefined) =>
      every((name) => (typeof from?.[name] === 'boolean' ? from[name]! : start.open[name]));
    return {
      width: every((name) => {
        const width = value?.width?.[name];
        return typeof width === 'number' && Number.isFinite(width) ? clampWidth(name, width) : start.width[name];
      }),
      open: open(value?.open),
      before: value?.before ? open(value.before) : null,
    };
  } catch {
    return start;
  }
}

export const withOpen = (state: PanelState, name: PanelName, open: boolean): PanelState => ({
  ...state,
  open: { ...state.open, [name]: open },
  before: null,
});
export const withFocus = (state: PanelState): PanelState =>
  state.before
    ? { ...state, open: state.before, before: null }
    : { ...state, open: every(() => false), before: state.open };

const server = startState(1440);
let state: PanelState | null = null;
const listeners = new Set<() => void>();

function current() {
  if (!state) {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(KEY);
    } catch {}
    state = readPanels(saved, window.innerWidth);
  }
  return state;
}
function set(next: PanelState) {
  state = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  listeners.forEach((listener) => listener());
}

export const panels = {
  show: (name: PanelName, open = true) => set(withOpen(current(), name, open)),
  toggle: (name: PanelName) => set(withOpen(current(), name, !current().open[name])),
  resize: (name: PanelName, width: number) =>
    set({ ...current(), width: { ...current().width, [name]: clampWidth(name, width) } }),
  focus: () => set(withFocus(current())),
  reset: () => set(startState(window.innerWidth)),
};

export const usePanels = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    current,
    () => server,
  );
