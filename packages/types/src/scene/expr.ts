/**
 * A small, safe formula language for simulation scenes: `closed ? V / R : 0`, `sin(t * 2) * 0.3`.
 *
 * Formulas are parsed into a tree and evaluated by walking it. Nothing is ever passed to `eval` or
 * `Function`, so a formula written by the AI (or anyone editing the JSON) can only do arithmetic on
 * the scene's own values.
 *
 * Grammar: numbers, true/false, names (state, derived values, `t` for seconds, `pi`), + - * / % ^,
 * comparisons (< <= > >= == !=), && || !, `a ? b : c`, parentheses and the functions in FUNCTIONS.
 */

export type Value = number | boolean;
export type Scope = (name: string) => Value | undefined;

type Node =
  | { k: 'num'; v: number }
  | { k: 'bool'; v: boolean }
  | { k: 'name'; v: string }
  | { k: 'un'; op: '-' | '!' | '+'; a: Node }
  | { k: 'bin'; op: string; a: Node; b: Node }
  | { k: 'if'; c: Node; a: Node; b: Node }
  | { k: 'call'; f: string; args: Node[] };

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  abs: Math.abs,
  sqrt: (x) => Math.sqrt(Math.max(0, x)),
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  atan2: Math.atan2,
  floor: Math.floor,
  ceil: Math.ceil,
  round: (x, digits = 0) => Math.round(x * 10 ** digits) / 10 ** digits,
  min: (...xs) => Math.min(...xs),
  max: (...xs) => Math.max(...xs),
  pow: Math.pow,
  exp: Math.exp,
  log: (x) => Math.log(Math.max(1e-12, x)),
  log10: (x) => Math.log10(Math.max(1e-12, x)),
  sign: Math.sign,
  clamp: (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x)),
  /** 0→1 smoothly between edges a and b. */
  smoothstep: (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1)));
    return t * t * (3 - 2 * t);
  },
  lerp: (a, b, t) => a + (b - a) * t,
  /** A 0..1 sawtooth with period p. */
  wave: (x, p = 1) => (((x / (p || 1)) % 1) + 1) % 1,
};
const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E };
/** Own keys only, so names like "constructor" never reach built-in object properties. */
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
/** Names every formula may use without declaring them. */
export const BUILTIN_NAMES = ['t', ...Object.keys(CONSTANTS)];
export const FORMULA_FUNCTIONS = Object.keys(FUNCTIONS);

export class FormulaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FormulaError';
  }
}

const TOKEN = /\s*(?:(\d+(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(&&|\|\||==|!=|<=|>=|[-+*/%^()<>!?:,]))/y;

function tokenize(src: string) {
  const out: string[] = [];
  TOKEN.lastIndex = 0;
  let i = 0;
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) break;
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(src);
    if (!m) throw new FormulaError(`Unexpected "${src.slice(i).trim()[0]}" in "${src}"`);
    out.push(m[1] ?? m[2] ?? m[3]!);
    i = TOKEN.lastIndex;
  }
  return out;
}

function parse(src: string): Node {
  if (src.length > 400) throw new FormulaError('Formula is too long (400 characters at most).');
  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const take = (t?: string) => {
    const tok = tokens[pos];
    if (t !== undefined && tok !== t) throw new FormulaError(`Expected "${t}" in "${src}"`);
    pos++;
    return tok;
  };
  const BIN: [string[], number][] = [
    [['||'], 1],
    [['&&'], 2],
    [['==', '!='], 3],
    [['<', '<=', '>', '>='], 4],
    [['+', '-'], 5],
    [['*', '/', '%'], 6],
  ];
  const prec = (op: string | undefined) => BIN.find(([ops]) => op && ops.includes(op))?.[1] ?? 0;

  function ternary(): Node {
    const c = binary(1);
    if (peek() === '?') {
      take();
      const a = ternary();
      take(':');
      const b = ternary();
      return { k: 'if', c, a, b };
    }
    return c;
  }
  function binary(min: number): Node {
    let left = unary();
    for (;;) {
      const op = peek();
      const p = prec(op);
      if (!p || p < min) return left;
      take();
      left = { k: 'bin', op: op!, a: left, b: binary(p + 1) };
    }
  }
  function unary(): Node {
    const t = peek();
    if (t === '-' || t === '!' || t === '+') {
      take();
      return { k: 'un', op: t, a: unary() };
    }
    return power();
  }
  function power(): Node {
    const base = atom();
    if (peek() === '^') {
      take();
      return { k: 'bin', op: '^', a: base, b: unary() };
    }
    return base;
  }
  function atom(): Node {
    const t = take();
    if (t === undefined) throw new FormulaError(`Formula "${src}" ends too early`);
    if (t === '(') {
      const inner = ternary();
      take(')');
      return inner;
    }
    if (/^[\d.]/.test(t)) return { k: 'num', v: Number(t) };
    if (t === 'true' || t === 'false') return { k: 'bool', v: t === 'true' };
    if (/^[A-Za-z_]/.test(t)) {
      if (peek() === '(') {
        if (!own(FUNCTIONS, t)) throw new FormulaError(`Unknown function "${t}"`);
        take();
        const args: Node[] = [];
        if (peek() !== ')')
          for (;;) {
            args.push(ternary());
            if (peek() === ',') take();
            else break;
          }
        take(')');
        return { k: 'call', f: t, args };
      }
      return { k: 'name', v: t };
    }
    throw new FormulaError(`Unexpected "${t}" in "${src}"`);
  }
  const tree = ternary();
  if (pos < tokens.length) throw new FormulaError(`Unexpected "${tokens[pos]}" in "${src}"`);
  return tree;
}

const cache = new Map<string, Node>();
function compiled(src: string) {
  let tree = cache.get(src);
  if (!tree) {
    tree = parse(src);
    if (cache.size > 2000) cache.clear();
    cache.set(src, tree);
  }
  return tree;
}

const num = (v: Value) => (typeof v === 'boolean' ? (v ? 1 : 0) : v);
const truthy = (v: Value) => (typeof v === 'boolean' ? v : v !== 0 && !Number.isNaN(v));

function run(n: Node, scope: Scope): Value {
  switch (n.k) {
    case 'num':
    case 'bool':
      return n.v;
    case 'name': {
      const v = scope(n.v) ?? (own(CONSTANTS, n.v) ? CONSTANTS[n.v] : undefined);
      if (typeof v !== 'number' && typeof v !== 'boolean') throw new FormulaError(`Unknown name "${n.v}"`);
      return v;
    }
    case 'un': {
      const a = run(n.a, scope);
      return n.op === '!' ? !truthy(a) : n.op === '-' ? -num(a) : num(a);
    }
    case 'if':
      return truthy(run(n.c, scope)) ? run(n.a, scope) : run(n.b, scope);
    case 'call':
      return FUNCTIONS[n.f]!(...n.args.map((a) => num(run(a, scope))));
    case 'bin': {
      if (n.op === '&&') return truthy(run(n.a, scope)) && truthy(run(n.b, scope));
      if (n.op === '||') return truthy(run(n.a, scope)) || truthy(run(n.b, scope));
      const a = run(n.a, scope),
        b = run(n.b, scope);
      switch (n.op) {
        case '==':
          return num(a) === num(b);
        case '!=':
          return num(a) !== num(b);
        case '<':
          return num(a) < num(b);
        case '<=':
          return num(a) <= num(b);
        case '>':
          return num(a) > num(b);
        case '>=':
          return num(a) >= num(b);
        case '+':
          return num(a) + num(b);
        case '-':
          return num(a) - num(b);
        case '*':
          return num(a) * num(b);
        case '/':
          return num(b) === 0 ? 0 : num(a) / num(b);
        case '%':
          return num(b) === 0 ? 0 : num(a) % num(b);
        case '^':
          return num(a) ** num(b);
      }
    }
  }
  throw new FormulaError('Bad formula');
}

/** Evaluates a formula (or passes a plain number/boolean through). */
export function evaluate(formula: string | number | boolean, scope: Scope): Value {
  if (typeof formula !== 'string') return formula;
  const v = run(compiled(formula), scope);
  return typeof v === 'number' && !Number.isFinite(v) ? 0 : v;
}
export const asNumber = (v: Value) => num(v);
export const asBool = (v: Value) => truthy(v);

/** Names a formula refers to (functions excluded). Throws FormulaError when it doesn't parse. */
export function formulaNames(formula: string): string[] {
  const names = new Set<string>();
  const walk = (n: Node): void => {
    if (n.k === 'name') names.add(n.v);
    else if (n.k === 'un') walk(n.a);
    else if (n.k === 'bin') (walk(n.a), walk(n.b));
    else if (n.k === 'if') (walk(n.c), walk(n.a), walk(n.b));
    else if (n.k === 'call') n.args.forEach(walk);
  };
  walk(compiled(formula));
  return [...names];
}

/**
 * The scope of a scene at time `t`: its state values, plus derived formulas worked out on demand
 * (each once per scope), with cycles reported instead of looping forever.
 */
export function sceneScope(
  state: Record<string, Value>,
  derived: Record<string, string | number | boolean>,
  t: number,
): Scope {
  const done = new Map<string, Value>();
  const busy = new Set<string>();
  const scope: Scope = (name) => {
    if (name === 't') return t;
    if (own(state, name)) return state[name];
    if (!own(derived, name)) return undefined;
    const known = done.get(name);
    if (known !== undefined) return known;
    if (busy.has(name)) throw new FormulaError(`"${name}" depends on itself`);
    busy.add(name);
    try {
      const v = evaluate(derived[name]!, scope);
      done.set(name, v);
      return v;
    } finally {
      busy.delete(name);
    }
  };
  return scope;
}

/** Evaluates without throwing: a broken formula gives `fallback`. */
export function safeEvaluate(formula: string | number | boolean | undefined, scope: Scope, fallback: Value = 0): Value {
  if (formula === undefined) return fallback;
  try {
    return evaluate(formula, scope);
  } catch {
    return fallback;
  }
}

/**
 * Fills `{formula}` or `{formula:2}` (two decimals) placeholders in a caption or label.
 */
export function fillTemplate(text: string, scope: Scope) {
  return text.replace(/\{([^{}:]+)(?::(\d))?\}/g, (_, formula: string, digits?: string) => {
    try {
      const v = evaluate(formula.trim(), scope);
      if (typeof v === 'boolean') return v ? 'on' : 'off';
      const d = digits === undefined ? 2 : Number(digits);
      return String(Math.round(v * 10 ** d) / 10 ** d);
    } catch {
      return '–';
    }
  });
}
/** The formulas inside a template's placeholders. */
export function templateFormulas(text: string) {
  return [...text.matchAll(/\{([^{}:]+)(?::\d)?\}/g)].map((m) => m[1]!.trim());
}
