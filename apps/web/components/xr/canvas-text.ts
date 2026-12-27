'use client';
/**
 * Text for VR and AR. Page elements can't be shown inside a headset, so labels and panels are drawn
 * with the 2D canvas into a texture. It uses the page's own font, so nothing is downloaded.
 */
import * as T from 'three';

export const XR_FONT = "'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif";

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Splits text into lines that fit `width` pixels. */
export function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max = 6) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = word;
    } else line = next;
    if (lines.length === max) break;
  }
  if (line && lines.length < max) lines.push(line);
  return lines;
}

/** A pill-shaped tag ("1 Battery") as a texture, with its aspect ratio. */
export function tagTexture(text: string, active = false) {
  const scale = 2;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = `700 ${28 * scale}px ${XR_FONT}`;
  const w = Math.ceil(ctx.measureText(text).width + 40 * scale);
  const h = 52 * scale;
  canvas.width = w;
  canvas.height = h;
  ctx.font = `700 ${28 * scale}px ${XR_FONT}`;
  roundRect(ctx, 2, 2, w - 4, h - 4, (h - 4) / 2);
  ctx.fillStyle = active ? '#5b4bdb' : 'rgba(17, 20, 38, 0.88)';
  ctx.fill();
  ctx.lineWidth = 3 * scale;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(text, w / 2, h / 2 + scale);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: w / h };
}

/** A soft round shadow that sits under an object placed on a real floor in AR. */
export function shadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.45)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(canvas);
}
