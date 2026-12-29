'use client';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const COLORS = ['#4338ca', '#7c3aed', '#d95120', '#d1983b', '#3979c5', '#5d9874', '#ec4899'];

/** A short burst of confetti over the whole screen. Draws nothing when motion is reduced. */
export function Confetti({ duration = 1800 }: { duration?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    el.width = w * dpr;
    el.height = h * dpr;
    ctx.scale(dpr, dpr);
    // Two bursts from the lower corners, plus a gentle shower from the top.
    const pieces = Array.from({ length: 170 }, (_, i) => {
      const side = i % 3;
      const fromLeft = side === 0;
      const shower = side === 2;
      const angle = shower ? Math.PI / 2 + (Math.random() - 0.5) * 0.6 : fromLeft ? -Math.PI / 3 - Math.random() * 0.5 : (-2 * Math.PI) / 3 + Math.random() * 0.5;
      const speed = shower ? 1 + Math.random() * 2 : 9 + Math.random() * 8;
      return {
        x: shower ? Math.random() * w : fromLeft ? -10 : w + 10,
        y: shower ? -20 - Math.random() * h * 0.3 : h * 0.75,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 5 + Math.random() * 6,
        color: COLORS[i % COLORS.length]!,
        spin: (Math.random() - 0.5) * 0.3,
        rot: Math.random() * Math.PI,
        round: Math.random() < 0.3,
      };
    });
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = now - start;
      ctx.clearRect(0, 0, w, h);
      const fade = Math.max(0, Math.min(1, (duration + 400 - t) / 500));
      for (const p of pieces) {
        p.vy += 0.28;
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.spin;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2.4, 0, Math.PI * 2);
          ctx.fill();
        } else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
      if (t < duration + 400) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [duration]);
  if (typeof document === 'undefined') return null;
  // On the body: inside an animated panel, `position: fixed` would follow the panel instead.
  return createPortal(<canvas ref={canvas} className="lc-confetti" aria-hidden />, document.body);
}
