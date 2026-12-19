import { describe, expect, it } from 'vitest';
import { AffineMatrix } from '../../src/server/jobs/lib/dom-matrix';

describe('serverless DOMMatrix fallback', () => {
  it('composes, inverts and transforms 2D affine matrices like DOMMatrix', () => {
    const m = new AffineMatrix([2, 0, 0, 3, 10, 20]);
    expect(m.transformPoint({ x: 1, y: 1 })).toMatchObject({ x: 12, y: 23 });
    const back = m.inverse().transformPoint({ x: 12, y: 23 });
    expect(back.x).toBeCloseTo(1);
    expect(back.y).toBeCloseTo(1);
    const t = new AffineMatrix().translate(5, 5).scale(2);
    expect([t.a, t.d, t.e, t.f]).toEqual([2, 2, 5, 5]);
    expect(new AffineMatrix().isIdentity).toBe(true);
  });
});
