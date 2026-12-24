/**
 * pdf.js builds matrices with `DOMMatrix` even when it only extracts text. Browsers provide it;
 * on a server its fallback loads the native `@napi-rs/canvas` binary, which serverless bundles do
 * not ship. Text extraction needs only 2D affine arithmetic, so install that before pdf.js loads.
 */
type MatrixInit = ArrayLike<number> | string | undefined;

class AffineMatrix {
  a = 1;
  b = 0;
  c = 0;
  d = 1;
  e = 0;
  f = 0;

  constructor(init?: MatrixInit) {
    if (init && typeof init !== 'string' && init.length >= 6) {
      const [a, b, c, d, e, f] = Array.from(init).map(Number);
      Object.assign(this, { a, b, c, d, e, f });
      if (init.length === 16) {
        const m = Array.from(init).map(Number);
        Object.assign(this, {
          a: m[0],
          b: m[1],
          c: m[4],
          d: m[5],
          e: m[12],
          f: m[13],
        });
      }
    }
  }

  get m11() {
    return this.a;
  }
  get m12() {
    return this.b;
  }
  get m21() {
    return this.c;
  }
  get m22() {
    return this.d;
  }
  get m41() {
    return this.e;
  }
  get m42() {
    return this.f;
  }
  get is2D() {
    return true;
  }
  get isIdentity() {
    return (
      this.a === 1 && this.b === 0 && this.c === 0 && this.d === 1 && this.e === 0 && this.f === 0
    );
  }

  multiplySelf(other: Partial<AffineMatrix> = {}) {
    const o = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, ...other };
    const { a, b, c, d, e, f } = this;
    this.a = a * o.a + c * o.b;
    this.b = b * o.a + d * o.b;
    this.c = a * o.c + c * o.d;
    this.d = b * o.c + d * o.d;
    this.e = a * o.e + c * o.f + e;
    this.f = b * o.e + d * o.f + f;
    return this;
  }
  preMultiplySelf(other: Partial<AffineMatrix> = {}) {
    const next = new AffineMatrix([
      other.a ?? 1,
      other.b ?? 0,
      other.c ?? 0,
      other.d ?? 1,
      other.e ?? 0,
      other.f ?? 0,
    ]);
    next.multiplySelf(this);
    Object.assign(this, {
      a: next.a,
      b: next.b,
      c: next.c,
      d: next.d,
      e: next.e,
      f: next.f,
    });
    return this;
  }
  translateSelf(tx = 0, ty = 0) {
    return this.multiplySelf({ a: 1, b: 0, c: 0, d: 1, e: tx, f: ty });
  }
  scaleSelf(sx = 1, sy = sx) {
    return this.multiplySelf({ a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 });
  }
  invertSelf() {
    const { a, b, c, d, e, f } = this;
    const det = a * d - b * c;
    if (!det) {
      Object.assign(this, { a: NaN, b: NaN, c: NaN, d: NaN, e: NaN, f: NaN });
      return this;
    }
    Object.assign(this, {
      a: d / det,
      b: -b / det,
      c: -c / det,
      d: a / det,
      e: (c * f - d * e) / det,
      f: (b * e - a * f) / det,
    });
    return this;
  }
  multiply(other?: Partial<AffineMatrix>) {
    return this.clone().multiplySelf(other);
  }
  translate(tx?: number, ty?: number) {
    return this.clone().translateSelf(tx, ty);
  }
  scale(sx?: number, sy?: number) {
    return this.clone().scaleSelf(sx, sy);
  }
  inverse() {
    return this.clone().invertSelf();
  }
  transformPoint(point: { x?: number; y?: number } = {}) {
    const x = point.x ?? 0;
    const y = point.y ?? 0;
    return {
      x: this.a * x + this.c * y + this.e,
      y: this.b * x + this.d * y + this.f,
      z: 0,
      w: 1,
    };
  }
  clone() {
    return new AffineMatrix([this.a, this.b, this.c, this.d, this.e, this.f]);
  }
}

export function ensureDomMatrix() {
  const scope = globalThis as { DOMMatrix?: unknown };
  if (typeof scope.DOMMatrix === 'undefined') scope.DOMMatrix = AffineMatrix;
}

export { AffineMatrix };
