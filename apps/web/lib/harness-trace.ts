'use client';
/**
 * What the lesson workspace is doing right now, step by step, for the demo page at /harness. Each
 * request to the server is recorded as it starts and ends, and passed to other tabs of this browser.
 * In memory only: a reload forgets the messages. Nothing in the product shows it.
 */
import { useEffect, useSyncExternalStore } from 'react';

export interface TraceEvent {
  readonly id: number;
  /** The message this work answers. */
  readonly turn: number;
  /** A node of lib/harness-map.ts. */
  readonly node: string;
  /** `fallback`: it finished without the AI, on rules. */
  readonly status: 'working' | 'done' | 'fallback' | 'failed';
  readonly startedAt: number;
  readonly endedAt?: number;
}

/** One thing the teacher said or chose. */
export interface TraceTurn {
  readonly id: number;
  readonly message: string;
  readonly at: number;
}

/** Where the lesson is: its step from 1 to 6, and the build when there is one. */
export interface TraceState {
  readonly turns: readonly TraceTurn[];
  readonly events: readonly TraceEvent[];
  readonly step: number;
  readonly taskId: string;
}
const EMPTY: TraceState = { turns: [], events: [], step: 1, taskId: '' };
let state = EMPTY;
const listeners = new Set<() => void>();
let nextId = 1;
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('leo-trace');
const set = (next: TraceState) => {
  state = next;
  listeners.forEach((tell) => tell());
  channel?.postMessage(next);
};
if (channel)
  channel.onmessage = ({ data }: MessageEvent<TraceState | 'hello'>) => {
    if (data === 'hello') {
      if (state !== EMPTY) channel.postMessage(state);
      return;
    }
    state = data;
    listeners.forEach((tell) => tell());
  };

/** A new message or choice. Work traced after it belongs to it. */
export function traceTurn(message: string) {
  const last = state.turns.at(-1);
  // The same message moving from the first chat into its lesson is still one turn.
  if (last && last.message === message && Date.now() - last.at < 60_000) return;
  set({ ...state, turns: [...state.turns, { id: nextId++, message, at: Date.now() }].slice(-30) });
}

/** A step that took no request: rules answered on the page. */
export function traceNote(node: string) {
  const now = Date.now();
  const event = { id: nextId++, turn: state.turns.at(-1)?.id ?? 0, node, status: 'fallback' as const, startedAt: now, endedAt: now };
  set({ ...state, events: [...state.events, event].slice(-120) });
}

export async function traced<T>(node: string, work: () => Promise<T>, usedRules?: (result: T) => boolean) {
  const id = nextId++;
  set({ ...state, events: [...state.events, { id, turn: state.turns.at(-1)?.id ?? 0, node, status: 'working' as const, startedAt: Date.now() }].slice(-120) });
  const end = (status: TraceEvent['status']) =>
    set({ ...state, events: state.events.map((e) => (e.id === id ? { ...e, status, endedAt: Date.now() } : e)) });
  try {
    const result = await work();
    end(usedRules?.(result) ? 'fallback' : 'done');
    return result;
  } catch (error) {
    end('failed');
    throw error;
  }
}

/** Another conversation: earlier requests stay on the map. */
export const clearTrace = () => traceAt(1, '');
export const traceAt = (step: number, taskId: string) => {
  if (state.step !== step || state.taskId !== taskId) set({ ...state, step, taskId });
};

export function useTrace() {
  useEffect(() => channel?.postMessage('hello'), []);
  return useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    () => state,
    () => EMPTY,
  );
}
