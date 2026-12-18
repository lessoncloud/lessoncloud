'use client';
import { useEffect, useState } from 'react';

/**
 * A 3D viewer embedded in a scrolling page must not swallow the mouse wheel, or the page stops
 * scrolling whenever the pointer crosses the model. Wheel zoom is armed once the person presses
 * inside the viewer (or uses Ctrl/⌘ + scroll, which is also a trackpad pinch) and disarmed when the
 * pointer leaves. With zoom off, OrbitControls returns before preventDefault, so the page scrolls.
 */
export function useScrollSafeZoom(node: HTMLElement | null, alwaysOn = false) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!node || alwaysOn) return;
    const arm = () => setArmed(true);
    const disarm = () => setArmed(false);
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      // Keep the browser from zooming the whole page and hand the gesture to the model instead.
      event.preventDefault();
      setArmed(true);
    };
    node.addEventListener('pointerdown', arm);
    node.addEventListener('pointerleave', disarm);
    node.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => {
      node.removeEventListener('pointerdown', arm);
      node.removeEventListener('pointerleave', disarm);
      node.removeEventListener('wheel', onWheel, { capture: true });
    };
  }, [node, alwaysOn]);
  return alwaysOn || armed;
}
