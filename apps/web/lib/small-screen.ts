'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';

/** Phones in either direction, and windows as narrow as one. Tablets have room for the editors. */
export const SMALL_SCREEN = '(max-width: 700px), (max-height: 500px) and (pointer: coarse)';

function watch(changed: () => void) {
  const media = window.matchMedia(SMALL_SCREEN);
  media.addEventListener('change', changed);
  return () => media.removeEventListener('change', changed);
}

/**
 * Whether an editor has room here. `phone`: never start it. `covered`: it was open and the window became
 * narrow, so keep it, with its unsaved work, behind a message. `unknown` until the browser answers.
 */
export function useEditorRoom(): 'unknown' | 'open' | 'phone' | 'covered' {
  const small = useSyncExternalStore<boolean | undefined>(
    watch,
    () => window.matchMedia(SMALL_SCREEN).matches,
    () => undefined,
  );
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (small === false) setOpened(true);
  }, [small]);
  if (small === undefined) return 'unknown';
  return !small ? 'open' : opened ? 'covered' : 'phone';
}
