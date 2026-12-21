'use client';
import { useEffect, type RefObject } from 'react';

const MENU = 'details[data-menu][open]';

/**
 * Floating `<details data-menu>` menus behave like menus everywhere in the workspace: opening one
 * closes the others, a press outside closes it, and Escape closes it and returns focus to its
 * summary. Inline disclosures (no `data-menu`) are left alone so several can stay open.
 */
export function useMenuLightDismiss() {
  useEffect(() => {
    const closeOthers = (keep: Element | null) => {
      for (const menu of document.querySelectorAll<HTMLDetailsElement>(MENU))
        if (!keep || !menu.contains(keep)) menu.open = false;
    };
    const onPointerDown = (event: PointerEvent) => closeOthers(event.target as Element | null);
    const onToggle = (event: Event) => {
      const target = event.target as HTMLDetailsElement;
      if (target instanceof HTMLDetailsElement && target.open && target.matches('[data-menu]'))
        closeOthers(target);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const menus = [...document.querySelectorAll<HTMLDetailsElement>(MENU)];
      const menu = menus.reverse().find((m) => m.contains(document.activeElement)) ?? menus[0];
      if (!menu) return;
      menu.open = false;
      menu.querySelector<HTMLElement>(':scope > summary')?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('toggle', onToggle, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('toggle', onToggle, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}

/** Close a state-driven popover on an outside press or Escape. */
export function useDismissable(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
) {
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && ref.current?.contains(document.activeElement)) close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close, ref]);
}
